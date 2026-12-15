import {
  ChannelType,
  type Client,
  type Guild,
  type GuildBasedChannel,
  type Message,
  type TextChannel,
  type NewsChannel,
  type ForumChannel,
  type ThreadChannel,
} from "discord.js";
import { ROL_CHANNEL_IDS, ROL_EXPORT_ENABLED } from "../config.js";
import {
  isAllowedChannel,
  isExportRootEmpty,
  rewriteJsonlWithMerge,
} from "./rolExport.js";
import { regenerateMdFromJsonl } from "./mdExport.js";

type AnyThreadParent = TextChannel | NewsChannel | ForumChannel;

const PAGE = 100;

/** Fetches every message in a channel/thread (oldest → newest). Pages in
 *  batches of 100 using the `before` cursor. */
async function fetchAllMessages(
  channel: TextChannel | NewsChannel | ThreadChannel,
): Promise<Message[]> {
  const all: Message[] = [];
  let before: string | undefined;
  while (true) {
    const page = await channel.messages.fetch({ limit: PAGE, before });
    if (page.size === 0) break;
    const arr = [...page.values()];
    all.push(...arr);
    if (page.size < PAGE) break;
    const oldest = arr[arr.length - 1];
    before = oldest.id;
  }
  return all.sort((a, b) =>
    Number(BigInt(a.createdTimestamp) - BigInt(b.createdTimestamp)),
  );
}

/** Every archived thread of a given type, paginated by archive timestamp. */
async function fetchAllArchivedThreads(
  parent: AnyThreadParent,
  type: "public" | "private",
): Promise<ThreadChannel[]> {
  const out: ThreadChannel[] = [];
  let before: Date | undefined;
  while (true) {
    let page;
    try {
      page = await parent.threads.fetchArchived({ type, limit: PAGE, before });
    } catch (err) {
      // Private archives require MANAGE_THREADS; skip gracefully.
      console.warn(
        `[RolBackfill] Could not fetch ${type} archived threads in ${parent.name}:`,
        (err as Error).message,
      );
      return out;
    }
    const threads = [...page.threads.values()];
    out.push(...threads);
    if (!page.hasMore || threads.length === 0) break;
    const oldest = threads.reduce((a, b) => {
      const at = a.archivedAt?.getTime() ?? Infinity;
      const bt = b.archivedAt?.getTime() ?? Infinity;
      return at < bt ? a : b;
    });
    if (!oldest.archivedAt) break;
    before = oldest.archivedAt;
  }
  return out;
}

async function gatherThreads(parent: AnyThreadParent): Promise<ThreadChannel[]> {
  const result: ThreadChannel[] = [];
  try {
    const active = await parent.threads.fetchActive();
    result.push(...active.threads.values());
  } catch (err) {
    console.warn(
      `[RolBackfill] Could not fetch active threads in ${parent.name}:`,
      (err as Error).message,
    );
  }
  result.push(...(await fetchAllArchivedThreads(parent, "public")));
  result.push(...(await fetchAllArchivedThreads(parent, "private")));
  // Dedupe by id in case a thread shows up in multiple buckets.
  const seen = new Set<string>();
  return result.filter((t) => {
    if (seen.has(t.id)) return false;
    seen.add(t.id);
    return true;
  });
}

async function backfillThread(
  thread: ThreadChannel,
  force = false,
): Promise<boolean> {
  if (!force && !isAllowedChannel(thread)) return false;
  let messages: Message[];
  try {
    messages = await fetchAllMessages(thread);
  } catch (err) {
    console.warn(
      `[RolBackfill] Could not fetch messages in thread ${thread.name}:`,
      (err as Error).message,
    );
    return false;
  }
  const starter = await thread.fetchStarterMessage().catch(() => null);
  const path = await rewriteJsonlWithMerge(thread, messages, starter);
  if (path) await regenerateMdFromJsonl(path);
  console.log(
    `[RolBackfill]   thread "${thread.name}": ${messages.length} msgs` +
      (starter ? " (+ starter)" : ""),
  );
  return true;
}

async function backfillChannel(
  channel: AnyThreadParent,
  force = false,
): Promise<number> {
  const isForum = channel.type === ChannelType.GuildForum;
  console.log(`[RolBackfill] Channel "${channel.name}" (forum=${isForum})`);

  if (!isForum) {
    const textCh = channel as TextChannel | NewsChannel;
    try {
      const messages = await fetchAllMessages(textCh);
      const path = await rewriteJsonlWithMerge(textCh, messages);
      if (path) await regenerateMdFromJsonl(path);
      console.log(
        `[RolBackfill]   channel body: ${messages.length} msgs`,
      );
    } catch (err) {
      console.warn(
        `[RolBackfill] Could not fetch messages in ${channel.name}:`,
        (err as Error).message,
      );
    }
  }

  const threads = await gatherThreads(channel);
  let kept = 0;
  for (const thread of threads) {
    if (await backfillThread(thread, force)) kept += 1;
  }
  console.log(
    `[RolBackfill]   ${kept}/${threads.length} thread(s) exported`,
  );
  return kept;
}

function isBackfillable(
  channel: GuildBasedChannel,
): channel is AnyThreadParent {
  return (
    channel.type === ChannelType.GuildText ||
    channel.type === ChannelType.GuildAnnouncement ||
    channel.type === ChannelType.GuildForum
  );
}

async function backfillGuild(guild: Guild): Promise<void> {
  console.log(`[RolBackfill] Guild "${guild.name}" (${guild.id})`);
  console.log(
    `[RolBackfill] Whitelist (${ROL_CHANNEL_IDS.size} id(s)): ` +
      `[${[...ROL_CHANNEL_IDS].join(", ")}]`,
  );
  try {
    await guild.channels.fetch();
  } catch (err) {
    console.warn(
      `[RolBackfill] Could not refresh channels in ${guild.name}:`,
      (err as Error).message,
    );
  }

  for (const channelId of ROL_CHANNEL_IDS) {
    const ch = guild.channels.cache.get(channelId);
    if (!ch) {
      console.warn(
        `[RolBackfill] ${channelId} → not found or not visible to the bot ` +
          `in this guild (wrong id, wrong guild, or missing permissions).`,
      );
      continue;
    }
    if (!isBackfillable(ch)) {
      console.warn(
        `[RolBackfill] ${channelId} → skipped: "${ch.name}" has type=${ch.type} ` +
          `(0=text, 4=category, 5=announcement, 13=stage, 15=forum). ` +
          `Only text/announcement/forum are backfillable.`,
      );
      continue;
    }
    if (!isAllowedChannel(ch)) {
      console.warn(
        `[RolBackfill] ${channelId} → skipped: "${ch.name}" rejected by isAllowedChannel ` +
          `(id not in whitelist after resolution — likely a bug, report it).`,
      );
      continue;
    }
    try {
      await backfillChannel(ch);
    } catch (err) {
      console.warn(
        `[RolBackfill] Channel ${ch.name} failed:`,
        (err as Error).message,
      );
    }
  }
}

export type ChannelBackfillStats = {
  channelName: string;
  threads: number;
  elapsedMs: number;
};

/** Backfills a single channel by ID, regardless of whether it's in the
 *  live-listener whitelist. The CLI invokes this; the whitelist is only
 *  used by the startup auto-backfill. Throws if the channel isn't in the
 *  guild or isn't a backfillable type. */
export async function backfillOneChannel(
  guild: Guild,
  channelId: string,
): Promise<ChannelBackfillStats> {
  const started = Date.now();
  try {
    await guild.channels.fetch();
  } catch (err) {
    console.warn(
      `[RolBackfill] Could not refresh channels in ${guild.name}:`,
      (err as Error).message,
    );
  }

  const ch = guild.channels.cache.get(channelId);
  if (!ch) {
    throw new Error(`Channel ${channelId} not found in guild ${guild.name}.`);
  }
  if (!isBackfillable(ch)) {
    throw new Error(
      `Channel ${ch.name} (type=${ch.type}) is not text/announcement/forum.`,
    );
  }

  const threads = await backfillChannel(ch, /* force */ true);
  return {
    channelName: ch.name,
    threads,
    elapsedMs: Date.now() - started,
  };
}

/** Runs once on startup: if the export dataset is empty, pulls full history
 *  for every channel in the whitelisted categories across every guild the
 *  bot is in. Safe to call when ROL_EXPORT_ENABLED is false — no-ops. */
export async function runBackfillIfEmpty(client: Client): Promise<void> {
  if (!ROL_EXPORT_ENABLED) {
    console.log("[RolBackfill] Disabled (ROL_CHANNEL_IDS is empty).");
    return;
  }
  const empty = await isExportRootEmpty();
  if (!empty) {
    console.log("[RolBackfill] Dataset not empty, skipping backfill.");
    return;
  }
  console.log("[RolBackfill] Dataset empty — starting backfill.");
  const started = Date.now();
  for (const guild of client.guilds.cache.values()) {
    try {
      await backfillGuild(guild);
    } catch (err) {
      console.warn(
        `[RolBackfill] Guild ${guild.name} failed:`,
        (err as Error).message,
      );
    }
  }
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`[RolBackfill] Finished in ${secs}s.`);
}
