import { promises as fs } from "fs";
import { dirname, join } from "path";
import type { Message, PartialMessage, ThreadChannel } from "discord.js";
import { ROL_EXPORT_ENABLED, ROL_EXPORT_PATH } from "../config.js";
import {
  channelDirName,
  isAllowedChannel,
  resolveContext,
  threadFileBase,
  type AnyChannel,
} from "./rolShared.js";
import {
  ensureChannelMd,
  ensureThreadMd,
  regenerateMdFromJsonl,
} from "./mdExport.js";

export { isAllowedChannel, channelDirName, threadFileBase };
export type { AnyChannel };

const writeLocks = new Map<string, Promise<unknown>>();

function withLock<T>(path: string, fn: () => Promise<T>): Promise<T> {
  const prev = writeLocks.get(path) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  writeLocks.set(
    path,
    next.catch(() => {}),
  );
  return next;
}

function filePathFor(channel: AnyChannel): string | null {
  const ctx = resolveContext(channel);
  if (!ctx) return null;
  const channelSlug = channelDirName(ctx.channel);
  const base = ctx.thread ? threadFileBase(ctx.thread) : "_channel";
  return join(ROL_EXPORT_PATH, channelSlug, `${base}.jsonl`);
}

async function ensureFile(path: string): Promise<void> {
  try {
    await fs.access(path);
    return;
  } catch {
    await fs.mkdir(dirname(path), { recursive: true });
    await fs.writeFile(path, "", "utf8");
  }
}

/** Plain-object version of a `create` record. The `isStarter` option marks a
 *  thread's starter message so the MD renderer can style it distinctly. The
 *  `overrideChannel` option retargets the record's channel/thread context —
 *  used when storing a parent-channel starter inside a thread's JSONL. */
export function buildCreateRecord(
  message: Message,
  opts: { isStarter?: boolean; overrideChannel?: AnyChannel } = {},
): Record<string, unknown> {
  const channel = opts.overrideChannel ?? (message.channel as AnyChannel);
  const ctx = resolveContext(channel);
  const record: Record<string, unknown> = {
    type: "create",
    id: message.id,
    ts: message.createdAt.toISOString(),
    editedTs: message.editedAt?.toISOString() ?? null,
    channelId: ctx?.channel.id ?? message.channelId,
    channelName: ctx?.channel.name ?? null,
    threadId: ctx?.thread?.id ?? null,
    threadName: ctx?.thread?.name ?? null,
    categoryId: ctx?.category?.id ?? null,
    categoryName: ctx?.category?.name ?? null,
    author: {
      id: message.author.id,
      username: message.author.username,
      globalName: message.author.globalName ?? null,
      displayName: message.member?.displayName ?? null,
      nickname: message.member?.nickname ?? null,
      bot: message.author.bot,
    },
    content: message.content ?? "",
    replyTo: message.reference?.messageId ?? null,
    attachments: [...message.attachments.values()].map((a) => ({
      id: a.id,
      name: a.name,
      url: a.url,
      contentType: a.contentType ?? null,
      size: a.size,
    })),
    stickers: [...message.stickers.values()].map((s) => ({
      id: s.id,
      name: s.name,
    })),
  };
  if (opts.isStarter) record.isStarter = true;
  return record;
}

function formatMessageJsonl(message: Message): string {
  return JSON.stringify(buildCreateRecord(message)) + "\n";
}

export function jsonlPathFor(channel: AnyChannel): string | null {
  return filePathFor(channel);
}

/** Creates the channel directory and its `_channel.jsonl` + `.md`. */
export async function ensureChannelFiles(channel: AnyChannel): Promise<void> {
  if (!isAllowedChannel(channel)) return;
  const path = filePathFor(channel);
  if (!path) return;
  await ensureFile(path);
  await ensureChannelMd(channel);
}

/** Creates the thread's `.jsonl` + `.md`. */
export async function ensureThreadFiles(thread: ThreadChannel): Promise<void> {
  if (!isAllowedChannel(thread)) return;
  const path = filePathFor(thread);
  if (!path) return;
  await ensureFile(path);
  await ensureThreadMd(thread);
}

/** Appends a new create record. Called on live `MessageCreate`. */
export async function appendMessage(message: Message): Promise<void> {
  if (!ROL_EXPORT_ENABLED) return;
  if (!message.inGuild()) return;
  if (!isAllowedChannel(message.channel as AnyChannel)) return;

  const path = filePathFor(message.channel as AnyChannel);
  if (!path) return;

  const line = formatMessageJsonl(message);

  await withLock(path, async () => {
    await ensureFile(path);
    await fs.appendFile(path, line, "utf8");
  });
  await regenerateMdFromJsonl(path);
}

/** Replaces an existing create record in place when the message is edited.
 *  If the record isn't found (e.g., created before the bot started tracking)
 *  this is a no-op — we don't invent history. */
export async function updateMessage(message: Message): Promise<void> {
  if (!ROL_EXPORT_ENABLED) return;
  if (!message.inGuild()) return;
  if (!isAllowedChannel(message.channel as AnyChannel)) return;

  const path = filePathFor(message.channel as AnyChannel);
  if (!path) return;

  await withLock(path, async () => {
    let raw: string;
    try {
      raw = await fs.readFile(path, "utf8");
    } catch {
      return;
    }
    const lines = raw.split("\n");
    const replacement = buildCreateRecord(message);
    let found = false;
    const next: string[] = [];
    for (const line of lines) {
      if (!line.trim()) {
        next.push(line);
        continue;
      }
      try {
        const rec = JSON.parse(line) as Record<string, unknown>;
        if (
          rec.type === "create" &&
          typeof rec.id === "string" &&
          rec.id === message.id
        ) {
          if (rec.isStarter) replacement.isStarter = true;
          next.push(JSON.stringify(replacement));
          found = true;
          continue;
        }
      } catch {
        /* skip */
      }
      next.push(line);
    }
    if (!found) return;
    await fs.writeFile(path, next.join("\n"), "utf8");
  });

  await regenerateMdFromJsonl(path);
}

/** Removes the create record for the given message id. No-op if absent. */
export async function removeMessage(
  message: Message | PartialMessage,
): Promise<void> {
  if (!ROL_EXPORT_ENABLED) return;
  const channel = message.channel as AnyChannel | null;
  if (!channel) return;
  if (!isAllowedChannel(channel)) return;

  const path = filePathFor(channel);
  if (!path) return;

  await withLock(path, async () => {
    let raw: string;
    try {
      raw = await fs.readFile(path, "utf8");
    } catch {
      return;
    }
    const lines = raw.split("\n");
    let found = false;
    const next: string[] = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const rec = JSON.parse(line) as Record<string, unknown>;
        if (
          rec.type === "create" &&
          typeof rec.id === "string" &&
          rec.id === message.id
        ) {
          found = true;
          continue;
        }
      } catch {
        /* skip */
      }
      next.push(line);
    }
    if (!found) return;
    await fs.writeFile(path, next.join("\n") + (next.length ? "\n" : ""), "utf8");
  });

  await regenerateMdFromJsonl(path);
}

function sortKey(r: Record<string, unknown>): number {
  if (typeof r.ts === "string") return Date.parse(r.ts);
  return 0;
}

/** Destructive merge for the backfill path. Reads the existing JSONL, keeps
 *  nothing (fetched Discord state is authoritative), and rewrites with just
 *  the fetched creates. If `starter` is provided it's included as the first
 *  `isStarter: true` create, with the thread's context so Markdown renders
 *  put it in the right file. Oldest → newest, no duplicates. */
export async function rewriteJsonlWithMerge(
  channel: AnyChannel,
  fetched: Message[],
  starter?: Message | null,
): Promise<string | null> {
  const path = filePathFor(channel);
  if (!path) return null;

  const creates = fetched.map((m) => buildCreateRecord(m));
  const all: Record<string, unknown>[] = starter
    ? [
        buildCreateRecord(starter, {
          isStarter: true,
          overrideChannel: channel,
        }),
        ...creates,
      ]
    : creates;
  all.sort((a, b) => sortKey(a) - sortKey(b));

  const content = all.map((r) => JSON.stringify(r) + "\n").join("");

  await withLock(path, async () => {
    await fs.mkdir(dirname(path), { recursive: true });
    await fs.writeFile(path, content, "utf8");
  });

  return path;
}

async function walkJsonl(root: string): Promise<string[]> {
  const out: string[] = [];
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(root, e.name);
    if (e.isDirectory()) {
      out.push(...(await walkJsonl(p)));
    } else if (e.isFile() && e.name.endsWith(".jsonl")) {
      out.push(p);
    }
  }
  return out;
}

async function migrateOne(path: string): Promise<boolean> {
  let raw: string;
  try {
    raw = await fs.readFile(path, "utf8");
  } catch {
    return false;
  }
  const records: Record<string, unknown>[] = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      records.push(JSON.parse(line) as Record<string, unknown>);
    } catch {
      /* skip malformed */
    }
  }

  const hasLegacy = records.some(
    (r) => r.type === "edit" || r.type === "delete",
  );
  if (!hasLegacy) return false;

  const byId = new Map<string, Record<string, unknown>>();
  // First pass: index creates.
  for (const r of records) {
    if (r.type === "create" && typeof r.id === "string") {
      byId.set(r.id, { ...r });
    }
  }
  // Second pass: replay edits/deletes in file order.
  for (const r of records) {
    if (r.type === "edit" && typeof r.id === "string") {
      const c = byId.get(r.id);
      if (c) {
        c.content = r.content;
        c.editedTs = r.editedTs;
        if (r.attachments) c.attachments = r.attachments;
      }
    } else if (r.type === "delete" && typeof r.id === "string") {
      byId.delete(r.id);
    }
  }

  const result = [...byId.values()].sort(
    (a, b) => sortKey(a) - sortKey(b),
  );
  const output = result.map((r) => JSON.stringify(r) + "\n").join("");
  await fs.writeFile(path, output, "utf8");
  return true;
}

/** One-time migration: compiles the canonical state out of any JSONL files
 *  that still carry legacy `edit`/`delete` event rows and rewrites them so
 *  the file only contains current `create` records. Safe to run every
 *  startup — no-ops once everything is canonical. */
export async function migrateLegacyJsonl(): Promise<void> {
  if (!ROL_EXPORT_ENABLED) return;
  const files = await walkJsonl(ROL_EXPORT_PATH);
  let migrated = 0;
  for (const f of files) {
    try {
      if (await migrateOne(f)) migrated += 1;
    } catch (err) {
      console.warn(
        `[Migrate] Failed to migrate ${f}:`,
        (err as Error).message,
      );
    }
  }
  if (migrated > 0) {
    console.log(`[Migrate] Rewrote ${migrated} legacy JSONL file(s) to canonical state.`);
  }
}

/** True if the export root doesn't exist or contains no files recursively. */
export async function isExportRootEmpty(): Promise<boolean> {
  if (!ROL_EXPORT_ENABLED) return false;
  try {
    const entries = await fs.readdir(ROL_EXPORT_PATH, { withFileTypes: true });
    if (!entries.length) return true;
    for (const e of entries) {
      const sub = join(ROL_EXPORT_PATH, e.name);
      if (e.isDirectory()) {
        const children = await fs.readdir(sub);
        if (children.length) return false;
      } else {
        return false;
      }
    }
    return true;
  } catch {
    await fs.mkdir(ROL_EXPORT_PATH, { recursive: true });
    return true;
  }
}
