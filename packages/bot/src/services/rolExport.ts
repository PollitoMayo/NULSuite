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
  appendDeleteMd,
  appendEditMd,
  appendMessageMd,
  ensureChannelMd,
  ensureThreadMd,
} from "./mdExport.js";

export { isAllowedChannel, channelDirName, threadFileBase };
export type { AnyChannel };

const writeLocks = new Map<string, Promise<unknown>>();

/** Serializes writes to the same path so concurrent messages in the same
 *  thread don't produce interleaved bytes. */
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

function formatMessageJsonl(message: Message): string {
  const ctx = resolveContext(message.channel as AnyChannel);
  const obj = {
    type: "create" as const,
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
  return JSON.stringify(obj) + "\n";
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

/** Appends a single message to its channel/thread JSONL file (and the parallel
 *  Markdown file). No-op if the channel isn't whitelisted or export is off. */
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
  await appendMessageMd(message);
}

/** Appends an edit event to the JSONL and a visible annotation to the MD. */
export async function appendEdit(message: Message): Promise<void> {
  if (!ROL_EXPORT_ENABLED) return;
  if (!message.inGuild()) return;
  if (!isAllowedChannel(message.channel as AnyChannel)) return;

  const path = filePathFor(message.channel as AnyChannel);
  if (!path) return;

  const ctx = resolveContext(message.channel as AnyChannel);
  const obj = {
    type: "edit" as const,
    id: message.id,
    editedTs: (message.editedAt ?? new Date()).toISOString(),
    channelId: ctx?.channel.id ?? message.channelId,
    channelName: ctx?.channel.name ?? null,
    threadId: ctx?.thread?.id ?? null,
    threadName: ctx?.thread?.name ?? null,
    categoryId: ctx?.category?.id ?? null,
    categoryName: ctx?.category?.name ?? null,
    content: message.content ?? "",
    attachments: [...message.attachments.values()].map((a) => ({
      id: a.id,
      name: a.name,
      url: a.url,
      contentType: a.contentType ?? null,
      size: a.size,
    })),
  };

  const line = JSON.stringify(obj) + "\n";
  await withLock(path, async () => {
    await ensureFile(path);
    await fs.appendFile(path, line, "utf8");
  });
  await appendEditMd(message);
}

/** Appends a delete event to the JSONL and a visible annotation to the MD. */
export async function appendDelete(
  message: Message | PartialMessage,
): Promise<void> {
  if (!ROL_EXPORT_ENABLED) return;
  const channel = message.channel as AnyChannel | null;
  if (!channel) return;
  if (!isAllowedChannel(channel)) return;

  const path = filePathFor(channel);
  if (!path) return;

  const ctx = resolveContext(channel);
  const obj = {
    type: "delete" as const,
    id: message.id,
    deletedTs: new Date().toISOString(),
    channelId: ctx?.channel.id ?? message.channelId ?? null,
    channelName: ctx?.channel.name ?? null,
    threadId: ctx?.thread?.id ?? null,
    threadName: ctx?.thread?.name ?? null,
    categoryId: ctx?.category?.id ?? null,
    categoryName: ctx?.category?.name ?? null,
  };

  const line = JSON.stringify(obj) + "\n";
  await withLock(path, async () => {
    await ensureFile(path);
    await fs.appendFile(path, line, "utf8");
  });
  await appendDeleteMd(message);
}

/** True if the export root doesn't exist or contains no files recursively.
 *  Used by the ready event to decide whether to kick off the backfill. */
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
