import { promises as fs } from "fs";
import { dirname, join } from "path";
import type { Message, ThreadChannel } from "discord.js";
import {
  ROL_EXPORT_ENABLED,
  ROL_EXPORT_PATH,
  ROL_EXPORT_TZ,
} from "../config.js";
import {
  channelDirName,
  isAllowedChannel,
  resolveContext,
  threadFileBase,
  type AnyChannel,
  type ChannelContext,
} from "./rolShared.js";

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

function mdPathFor(channel: AnyChannel): string | null {
  const ctx = resolveContext(channel);
  if (!ctx) return null;
  const channelSlug = channelDirName(ctx.channel);
  const base = ctx.thread ? threadFileBase(ctx.thread) : "_channel";
  return join(ROL_EXPORT_PATH, channelSlug, `${base}.md`);
}

function yamlStr(v: string | null): string {
  if (v === null) return "null";
  return `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function yamlBool(v: boolean | null | undefined): string {
  if (v === true) return "true";
  if (v === false) return "false";
  return "null";
}

// ──────────────────────────────────────────────────────────────────────────
// Timestamps in the configured timezone.
// ──────────────────────────────────────────────────────────────────────────

const tsFormatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: ROL_EXPORT_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatTs(d: Date): string {
  const parts = tsFormatter.formatToParts(d);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")} ${pick("hour")}:${pick("minute")}`;
}

// ──────────────────────────────────────────────────────────────────────────
// Content scrubbing.
// ──────────────────────────────────────────────────────────────────────────

function stripCustomEmojis(content: string): string {
  return content.replace(/<a?:(\w+):\d+>/g, ":$1:");
}

function escapeLeadingHeaders(content: string): string {
  return content.replace(/^(#{1,6})(\s)/gm, "\\$1$2");
}

function escapeFrontmatterDelim(content: string): string {
  return content.replace(/^---$/gm, "— — —");
}

function renderBody(content: string): string {
  if (!content?.trim()) return "*(sin texto)*";
  let out = content.trim();
  out = stripCustomEmojis(out);
  out = escapeLeadingHeaders(out);
  out = escapeFrontmatterDelim(out);
  return out;
}

// ──────────────────────────────────────────────────────────────────────────
// Frontmatter.
// ──────────────────────────────────────────────────────────────────────────

type FrontmatterState = {
  lastMessageId?: string | null;
  lastMessageTs?: string | null;
  lastEditedTs?: string | null;
  archived?: boolean | null;
  locked?: boolean | null;
};

function fileTitle(ctx: ChannelContext): string {
  return ctx.thread?.name ?? ctx.channel.name;
}

export function buildFrontmatter(
  ctx: ChannelContext,
  state: FrontmatterState = {},
): string {
  const lines = ["---"];
  lines.push("aliases:");
  lines.push(`  - ${yamlStr(fileTitle(ctx))}`);
  lines.push(`channel: ${yamlStr(ctx.channel.name)}`);
  lines.push(`channelId: ${yamlStr(ctx.channel.id)}`);
  if (ctx.thread) {
    lines.push(`thread: ${yamlStr(ctx.thread.name)}`);
    lines.push(`threadId: ${yamlStr(ctx.thread.id)}`);
  } else {
    lines.push("thread: null");
    lines.push("threadId: null");
  }
  if (ctx.category) {
    lines.push(`category: ${yamlStr(ctx.category.name)}`);
    lines.push(`categoryId: ${yamlStr(ctx.category.id)}`);
  } else {
    lines.push("category: null");
    lines.push("categoryId: null");
  }
  lines.push(`generatedAt: ${yamlStr(new Date().toISOString())}`);
  lines.push(`lastMessageId: ${state.lastMessageId ? yamlStr(state.lastMessageId) : "null"}`);
  lines.push(`lastMessageTs: ${state.lastMessageTs ? yamlStr(state.lastMessageTs) : "null"}`);
  lines.push(`lastEditedTs: ${state.lastEditedTs ? yamlStr(state.lastEditedTs) : "null"}`);
  lines.push(`archived: ${yamlBool(state.archived ?? null)}`);
  lines.push(`locked: ${yamlBool(state.locked ?? null)}`);
  lines.push("tags:");
  lines.push("  - rol");
  if (ctx.thread) lines.push("  - hilo");
  lines.push("---");
  return lines.join("\n") + "\n\n";
}

function buildInitialFile(
  ctx: ChannelContext,
  state: FrontmatterState = {},
): string {
  return buildFrontmatter(ctx, state) + `# ${fileTitle(ctx)}\n\n`;
}

async function updateFrontmatterFields(
  path: string,
  updates: Record<string, string>,
): Promise<void> {
  let content: string;
  try {
    content = await fs.readFile(path, "utf8");
  } catch {
    return;
  }
  if (!content.startsWith("---\n")) return;
  const end = content.indexOf("\n---\n", 4);
  if (end === -1) return;

  const fm = content.slice(4, end);
  const body = content.slice(end + 5);
  const lines = fm.split("\n");
  for (const [key, value] of Object.entries(updates)) {
    const newLine = `${key}: ${value}`;
    const idx = lines.findIndex((l) => l.startsWith(`${key}:`));
    if (idx >= 0) lines[idx] = newLine;
    else lines.push(newLine);
  }
  const next = `---\n${lines.join("\n")}\n---\n${body}`;
  await fs.writeFile(path, next, "utf8");
}

// ──────────────────────────────────────────────────────────────────────────
// Message rendering (canonical only — no edit/delete events).
// ──────────────────────────────────────────────────────────────────────────

export function splitNickname(
  raw: string | null | undefined,
): { user: string; character: string | null } {
  if (!raw) return { user: "", character: null };
  const idx = raw.indexOf("|");
  if (idx < 0) return { user: raw.trim(), character: null };
  return {
    user: raw.slice(0, idx).trim(),
    character: raw.slice(idx + 1).trim() || null,
  };
}

function authorHeader(
  nickname: string | null,
  globalName: string | null,
  username: string,
): string {
  const parts = splitNickname(nickname);
  if (parts.character) {
    return `**${parts.character}** · ${parts.user} *(@${username})*`;
  }
  const primary = nickname || globalName || username;
  if (primary === username) return `**${primary}**`;
  return `**${primary}** *(@${username})*`;
}

function isImage(a: { name: string | null; contentType?: string | null }): boolean {
  if (a.contentType && a.contentType.startsWith("image/")) return true;
  if (a.name && /\.(png|jpe?g|gif|webp|bmp|avif|tiff?)$/i.test(a.name)) return true;
  return false;
}

function attachmentsLine(
  attachments: Array<{ name: string | null; contentType?: string | null }>,
): string {
  if (!attachments.length) return "";
  const parts = attachments.map((a) => {
    if (isImage(a)) return "[imagen]";
    return `[archivo: ${a.name ?? "sin-nombre"}]`;
  });
  return `\n📎 ${parts.join(" · ")}`;
}

type RenderMessageInput = {
  id: string;
  ts: Date;
  editedTs: Date | null;
  nickname: string | null;
  globalName: string | null;
  username: string;
  content: string;
  replyTo: string | null;
  attachments: Array<{ name: string | null; contentType?: string | null }>;
  isStarter?: boolean;
  parentChannelName?: string | null; // for starter block label
};

function renderCreate(m: RenderMessageInput): string {
  const header = authorHeader(m.nickname, m.globalName, m.username);
  const ts = formatTs(m.ts);
  const editedSuffix = m.editedTs
    ? ` *(editado ${formatTs(m.editedTs)})*`
    : "";
  const reply = m.replyTo ? `\n↩ *responde a \`${m.replyTo}\`*` : "";
  const body = renderBody(m.content);
  const attach = attachmentsLine(m.attachments);

  const messageBlock =
    `${header} · *${ts}*${editedSuffix} · \`${m.id}\`${reply}\n` +
    `${body}${attach}\n\n`;

  if (!m.isStarter) return messageBlock;

  const parent = m.parentChannelName ? ` (desde #${m.parentChannelName})` : "";
  const label = `> 📍 *Mensaje inicial del hilo${parent}*\n\n`;
  return label + messageBlock + "---\n\n";
}

// ──────────────────────────────────────────────────────────────────────────
// ensureChannelMd / ensureThreadMd — scaffold files with just frontmatter.
// ──────────────────────────────────────────────────────────────────────────

function threadState(channel: AnyChannel): FrontmatterState {
  if ("isThread" in channel && channel.isThread()) {
    const t = channel as ThreadChannel;
    return { archived: t.archived ?? null, locked: t.locked ?? null };
  }
  return { archived: null, locked: null };
}

async function ensureHeader(path: string, channel: AnyChannel): Promise<void> {
  try {
    await fs.access(path);
    return;
  } catch {
    const ctx = resolveContext(channel);
    if (!ctx) return;
    await fs.mkdir(dirname(path), { recursive: true });
    await fs.writeFile(path, buildInitialFile(ctx, threadState(channel)), "utf8");
  }
}

export async function ensureChannelMd(channel: AnyChannel): Promise<void> {
  if (!isAllowedChannel(channel)) return;
  const path = mdPathFor(channel);
  if (!path) return;
  await ensureHeader(path, channel);
}

export async function ensureThreadMd(thread: ThreadChannel): Promise<void> {
  if (!isAllowedChannel(thread)) return;
  const path = mdPathFor(thread);
  if (!path) return;
  await ensureHeader(path, thread);
}

/** Refreshes the thread's archived/locked state in the MD frontmatter. */
export async function updateThreadStateMd(
  thread: ThreadChannel,
): Promise<void> {
  if (!ROL_EXPORT_ENABLED) return;
  if (!isAllowedChannel(thread)) return;
  const path = mdPathFor(thread);
  if (!path) return;
  await withLock(path, async () => {
    await ensureHeader(path, thread);
    await updateFrontmatterFields(path, {
      archived: yamlBool(thread.archived ?? null),
      locked: yamlBool(thread.locked ?? null),
    });
  });
}

// ──────────────────────────────────────────────────────────────────────────
// MD build from JSONL (canonical only).
// ──────────────────────────────────────────────────────────────────────────

type CreateRecord = {
  type: "create";
  id: string;
  ts: string;
  editedTs: string | null;
  channelId: string;
  channelName: string | null;
  threadId: string | null;
  threadName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  author: {
    id: string;
    username: string;
    globalName: string | null;
    displayName: string | null;
    nickname?: string | null;
    bot: boolean;
  };
  content: string;
  replyTo: string | null;
  attachments: Array<{
    id: string;
    name: string | null;
    url: string;
    contentType?: string | null;
  }>;
  isStarter?: boolean;
};

function contextFromRecord(rec: CreateRecord): ChannelContext {
  return {
    channel: { id: rec.channelId, name: rec.channelName ?? "canal" },
    thread: rec.threadId
      ? { id: rec.threadId, name: rec.threadName ?? "hilo" }
      : null,
    category: rec.categoryId
      ? { id: rec.categoryId, name: rec.categoryName ?? "" }
      : null,
  };
}

function renderCreateFromRecord(rec: CreateRecord): string {
  return renderCreate({
    id: rec.id,
    ts: new Date(rec.ts),
    editedTs: rec.editedTs ? new Date(rec.editedTs) : null,
    nickname: rec.author.nickname ?? rec.author.displayName ?? null,
    globalName: rec.author.globalName ?? null,
    username: rec.author.username,
    content: rec.content ?? "",
    replyTo: rec.replyTo ?? null,
    attachments: rec.attachments.map((a) => ({
      name: a.name ?? null,
      contentType: a.contentType ?? null,
    })),
    isStarter: rec.isStarter ?? false,
    parentChannelName: rec.channelName ?? null,
  });
}

async function buildMdFromJsonl(jsonlPath: string): Promise<string | null> {
  let raw: string;
  try {
    raw = await fs.readFile(jsonlPath, "utf8");
  } catch {
    return null;
  }
  const records: CreateRecord[] = [];
  for (const l of raw.split("\n")) {
    if (!l.trim()) continue;
    try {
      const parsed = JSON.parse(l);
      if (parsed?.type === "create") records.push(parsed as CreateRecord);
    } catch {
      /* skip malformed */
    }
  }
  if (!records.length) return null;

  // Context for frontmatter: prefer the first non-starter record (actual
  // thread context), falling back to the starter if that's all we have.
  const contextSource =
    records.find((r) => !r.isStarter) ?? records[0];

  let lastMessageId: string | null = null;
  let lastMessageTs: string | null = null;
  let lastEditedTs: string | null = null;
  for (const r of records) {
    if (r.isStarter) continue;
    lastMessageId = r.id;
    lastMessageTs = r.ts;
    if (r.editedTs && (!lastEditedTs || r.editedTs > lastEditedTs)) {
      lastEditedTs = r.editedTs;
    }
  }

  const parts: string[] = [];
  parts.push(
    buildInitialFile(contextFromRecord(contextSource), {
      lastMessageId,
      lastMessageTs,
      lastEditedTs,
      archived: null,
      locked: null,
    }),
  );
  for (const r of records) parts.push(renderCreateFromRecord(r));
  return parts.join("");
}

/** Builds (or rebuilds) the `.md` next to a given `.jsonl`. Preserves the
 *  `archived`/`locked` state if it was already in the file's frontmatter
 *  (those are supplied by live `ThreadUpdate` events, not derivable from
 *  JSONL). Idempotent. */
export async function regenerateMdFromJsonl(
  jsonlPath: string,
): Promise<boolean> {
  const mdPath = jsonlPath.replace(/\.jsonl$/, ".md");

  // Snapshot archived/locked from existing MD (if any) so we don't lose
  // thread state tracked by the live listener.
  let archived: boolean | null = null;
  let locked: boolean | null = null;
  try {
    const existing = await fs.readFile(mdPath, "utf8");
    const archMatch = existing.match(/^archived:\s*(true|false|null)/m);
    const lockMatch = existing.match(/^locked:\s*(true|false|null)/m);
    if (archMatch) archived = archMatch[1] === "true" ? true : archMatch[1] === "false" ? false : null;
    if (lockMatch) locked = lockMatch[1] === "true" ? true : lockMatch[1] === "false" ? false : null;
  } catch {
    /* no existing MD — fine */
  }

  const content = await buildMdFromJsonl(jsonlPath);
  if (content === null) {
    // No records → clean up stray MD if any
    try {
      await fs.unlink(mdPath);
    } catch {
      /* fine */
    }
    return false;
  }

  await fs.writeFile(mdPath, content, "utf8");
  if (archived !== null || locked !== null) {
    await updateFrontmatterFields(mdPath, {
      archived: yamlBool(archived),
      locked: yamlBool(locked),
    });
  }
  return true;
}

// ──────────────────────────────────────────────────────────────────────────
// Hydrator: generate missing `.md` from existing `.jsonl`. Walks the vault.
// ──────────────────────────────────────────────────────────────────────────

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

async function hydrateOne(jsonlPath: string): Promise<boolean> {
  const mdPath = jsonlPath.replace(/\.jsonl$/, ".md");
  try {
    await fs.access(mdPath);
    return false;
  } catch {
    /* need to build */
  }
  const content = await buildMdFromJsonl(jsonlPath);
  if (content === null) return false;
  await fs.writeFile(mdPath, content, "utf8");
  return true;
}

export async function hydrateMdFromJsonl(): Promise<void> {
  if (!ROL_EXPORT_ENABLED) return;
  const files = await walkJsonl(ROL_EXPORT_PATH);
  if (!files.length) return;
  let built = 0;
  for (const p of files) {
    try {
      if (await hydrateOne(p)) built += 1;
    } catch (err) {
      console.warn(
        `[MdHydrator] Failed to hydrate ${p}:`,
        (err as Error).message,
      );
    }
  }
  if (built > 0) {
    console.log(`[MdHydrator] Built ${built} .md file(s) from existing JSONL.`);
  }
}
