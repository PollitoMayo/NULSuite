import { promises as fs } from "fs";
import { dirname, join } from "path";
import type { Message, PartialMessage, ThreadChannel } from "discord.js";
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
// Human-readable timestamps in the configured timezone.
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
  // sv-SE gives `2026-04-15 20:34` which is both parseable and human-friendly.
  // We append the short zone name so the reader always knows what tz it is in.
  const parts = tsFormatter.formatToParts(d);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const date = `${pick("year")}-${pick("month")}-${pick("day")}`;
  const time = `${pick("hour")}:${pick("minute")}`;
  return `${date} ${time}`;
}

// ──────────────────────────────────────────────────────────────────────────
// Content scrubbing.
// ──────────────────────────────────────────────────────────────────────────

/** Converts `<:name:id>` / `<a:name:id>` (Discord custom emoji syntax) to the
 *  shortcode form `:name:`. Obsidian can't render the custom image but at
 *  least shows the name instead of the raw mention. */
function stripCustomEmojis(content: string): string {
  return content.replace(/<a?:(\w+):\d+>/g, ":$1:");
}

/** Escapes leading `#` so a user's message starting with `# foo` doesn't
 *  turn into a top-level heading in the vault. We prepend a backslash which
 *  Markdown treats as a literal. Covers h1 through h6. */
function escapeLeadingHeaders(content: string): string {
  return content.replace(/^(#{1,6})(\s)/gm, "\\$1$2");
}

/** Escapes the frontmatter delimiter `---` on its own line so we never
 *  accidentally close/open YAML inside a message body. */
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

/** Full initial file content: frontmatter + H1 heading. Writing the title
 *  as an H1 lets Obsidian show a readable title even though the filename
 *  is just the channel/thread ID. */
function buildInitialFile(
  ctx: ChannelContext,
  state: FrontmatterState = {},
): string {
  return buildFrontmatter(ctx, state) + `# ${fileTitle(ctx)}\n\n`;
}

/** In-place update of specific keys in the frontmatter block. Preserves the
 *  rest of the frontmatter and the entire body. Caller supplies pre-encoded
 *  YAML values (use yamlStr/yamlBool). */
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
// Message formatters.
// ──────────────────────────────────────────────────────────────────────────

/** Splits a server nickname of the form "Usuario | Personaje" into
 *  { user, character }. If no pipe, returns { user: raw, character: null }. */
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
    // Server nickname was "Usuario | Personaje" — character takes center stage.
    return `**${parts.character}** · ${parts.user} *(@${username})*`;
  }
  const primary = nickname || globalName || username;
  if (primary === username) return `**${primary}**`;
  return `**${primary}** *(@${username})*`;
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

function isImage(a: { name: string | null; contentType?: string | null }): boolean {
  if (a.contentType && a.contentType.startsWith("image/")) return true;
  if (a.name && /\.(png|jpe?g|gif|webp|bmp|avif|tiff?)$/i.test(a.name)) return true;
  return false;
}

type RenderMessageInput = {
  id: string;
  ts: Date;
  nickname: string | null;
  globalName: string | null;
  username: string;
  content: string;
  replyTo: string | null;
  attachments: Array<{ name: string | null; contentType?: string | null }>;
};

function renderCreate(m: RenderMessageInput): string {
  const header = authorHeader(m.nickname, m.globalName, m.username);
  const ts = formatTs(m.ts);
  const reply = m.replyTo ? `\n↩ *responde a \`${m.replyTo}\`*` : "";
  const body = renderBody(m.content);
  const attach = attachmentsLine(m.attachments);
  return `${header} · *${ts}* · \`${m.id}\`${reply}\n${body}${attach}\n\n`;
}

function renderEdit(id: string, when: Date, content: string): string {
  const ts = formatTs(when);
  const body = renderBody(content);
  return (
    `> ✏️ *Editado · ${ts} · mensaje \`${id}\`*\n` +
    body
      .split("\n")
      .map((l) => `> ${l}`)
      .join("\n") +
    "\n\n"
  );
}

function renderDelete(id: string, when: Date): string {
  return `> 🗑️ *Borrado · ${formatTs(when)} · mensaje \`${id}\`*\n\n`;
}

// ──────────────────────────────────────────────────────────────────────────
// Public API: ensure / append.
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

export async function appendMessageMd(message: Message): Promise<void> {
  if (!ROL_EXPORT_ENABLED) return;
  if (!message.inGuild()) return;
  if (!isAllowedChannel(message.channel as AnyChannel)) return;

  const path = mdPathFor(message.channel as AnyChannel);
  if (!path) return;

  const body = renderCreate({
    id: message.id,
    ts: message.createdAt,
    nickname: message.member?.nickname ?? null,
    globalName: message.author.globalName ?? null,
    username: message.author.username,
    content: message.content ?? "",
    replyTo: message.reference?.messageId ?? null,
    attachments: [...message.attachments.values()].map((a) => ({
      name: a.name ?? null,
      contentType: a.contentType ?? null,
    })),
  });

  await withLock(path, async () => {
    await ensureHeader(path, message.channel as AnyChannel);
    await fs.appendFile(path, body, "utf8");
    await updateFrontmatterFields(path, {
      lastMessageId: yamlStr(message.id),
      lastMessageTs: yamlStr(message.createdAt.toISOString()),
    });
  });
}

export async function appendEditMd(message: Message): Promise<void> {
  if (!ROL_EXPORT_ENABLED) return;
  if (!message.inGuild()) return;
  if (!isAllowedChannel(message.channel as AnyChannel)) return;

  const path = mdPathFor(message.channel as AnyChannel);
  if (!path) return;

  const when = message.editedAt ?? new Date();
  const body = renderEdit(message.id, when, message.content ?? "");

  await withLock(path, async () => {
    await ensureHeader(path, message.channel as AnyChannel);
    await fs.appendFile(path, body, "utf8");
    await updateFrontmatterFields(path, {
      lastEditedTs: yamlStr(when.toISOString()),
    });
  });
}

export async function appendDeleteMd(
  message: Message | PartialMessage,
): Promise<void> {
  if (!ROL_EXPORT_ENABLED) return;
  const channel = message.channel as AnyChannel | null;
  if (!channel) return;
  if (!isAllowedChannel(channel)) return;

  const path = mdPathFor(channel);
  if (!path) return;

  const when = new Date();
  const body = renderDelete(message.id ?? "unknown", when);

  await withLock(path, async () => {
    await ensureHeader(path, channel);
    await fs.appendFile(path, body, "utf8");
    await updateFrontmatterFields(path, {
      lastEditedTs: yamlStr(when.toISOString()),
    });
  });
}

/** If this thread has a starter message (the parent-channel message the
 *  thread was spawned from), fetches it and appends it to the top of the
 *  thread's MD so the transcript reads self-contained. Idempotent — the
 *  `starterAdded: true` frontmatter flag guards against duplicates. */
export async function ensureThreadStarterMd(
  thread: ThreadChannel,
): Promise<void> {
  if (!ROL_EXPORT_ENABLED) return;
  if (!isAllowedChannel(thread)) return;
  const path = mdPathFor(thread);
  if (!path) return;

  let content: string;
  try {
    content = await fs.readFile(path, "utf8");
  } catch {
    return;
  }
  if (/^starterAdded:\s*true\s*$/m.test(content)) return;

  const starter = await thread.fetchStarterMessage().catch(() => null);

  await withLock(path, async () => {
    if (starter) {
      const parentName = thread.parent?.name ?? "";
      const label =
        `> 📍 *Mensaje inicial del hilo` +
        (parentName ? ` (desde #${parentName})` : "") +
        `*\n\n`;
      const rendered = renderCreate({
        id: starter.id,
        ts: starter.createdAt,
        nickname: starter.member?.nickname ?? null,
        globalName: starter.author.globalName ?? null,
        username: starter.author.username,
        content: starter.content ?? "",
        replyTo: starter.reference?.messageId ?? null,
        attachments: [...starter.attachments.values()].map((a) => ({
          name: a.name ?? null,
          contentType: a.contentType ?? null,
        })),
      });
      await fs.appendFile(path, label + rendered + "---\n\n", "utf8");
    }
    await updateFrontmatterFields(path, { starterAdded: "true" });
  });
}

/** Refreshes the thread's archived/locked state in the MD frontmatter.
 *  Called from the ThreadUpdate listener. */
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
// Hydrator: regenerate `.md` files from existing `.jsonl`.
// ──────────────────────────────────────────────────────────────────────────

type JsonlRecord =
  | CreateRecord
  | EditRecord
  | DeleteRecord
  | Record<string, unknown>;

type CreateRecord = {
  type: "create";
  id: string;
  ts: string;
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
};

type EditRecord = {
  type: "edit";
  id: string;
  editedTs: string;
  content: string;
};

type DeleteRecord = {
  type: "delete";
  id: string;
  deletedTs: string;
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
    nickname: rec.author.nickname ?? rec.author.displayName ?? null,
    globalName: rec.author.globalName ?? null,
    username: rec.author.username,
    content: rec.content ?? "",
    replyTo: rec.replyTo ?? null,
    attachments: rec.attachments.map((a) => ({
      name: a.name ?? null,
      contentType: a.contentType ?? null,
    })),
  });
}

function renderEditFromRecord(rec: EditRecord): string {
  return renderEdit(rec.id, new Date(rec.editedTs), rec.content ?? "");
}

function renderDeleteFromRecord(rec: DeleteRecord): string {
  return renderDelete(rec.id, new Date(rec.deletedTs));
}

async function buildMdFromJsonl(
  jsonlPath: string,
  starterBlock?: string,
): Promise<string | null> {
  let raw: string;
  try {
    raw = await fs.readFile(jsonlPath, "utf8");
  } catch {
    return null;
  }
  const records: JsonlRecord[] = [];
  for (const l of raw.split("\n")) {
    if (!l.trim()) continue;
    try {
      records.push(JSON.parse(l) as JsonlRecord);
    } catch {
      /* skip malformed */
    }
  }

  const firstCreate = records.find(
    (r): r is CreateRecord =>
      typeof r === "object" &&
      r !== null &&
      (r as { type?: unknown }).type === "create",
  );
  if (!firstCreate) return null;

  let lastMessageId: string | null = null;
  let lastMessageTs: string | null = null;
  let lastEditedTs: string | null = null;
  for (const r of records) {
    const t = (r as { type?: unknown }).type;
    if (t === "create") {
      const c = r as CreateRecord;
      lastMessageId = c.id;
      lastMessageTs = c.ts;
    } else if (t === "edit") {
      lastEditedTs = (r as EditRecord).editedTs;
    } else if (t === "delete") {
      lastEditedTs = (r as DeleteRecord).deletedTs;
    }
  }

  const parts: string[] = [];
  parts.push(
    buildInitialFile(contextFromRecord(firstCreate), {
      lastMessageId,
      lastMessageTs,
      lastEditedTs,
      archived: null,
      locked: null,
    }),
  );
  if (starterBlock) parts.push(starterBlock);
  for (const r of records) {
    const t = (r as { type?: unknown }).type;
    if (t === "create") parts.push(renderCreateFromRecord(r as CreateRecord));
    else if (t === "edit") parts.push(renderEditFromRecord(r as EditRecord));
    else if (t === "delete") parts.push(renderDeleteFromRecord(r as DeleteRecord));
  }

  return parts.join("");
}

async function hydrateOne(jsonlPath: string): Promise<boolean> {
  const mdPath = jsonlPath.replace(/\.jsonl$/, ".md");
  try {
    await fs.access(mdPath);
    return false;
  } catch {
    /* generate */
  }
  const content = await buildMdFromJsonl(jsonlPath);
  if (content === null) return false;
  await fs.writeFile(mdPath, content, "utf8");
  return true;
}

/** Destructive regeneration used by the backfill flow after a JSONL rewrite.
 *  Always overwrites the `.md`. If `starterBlock` is supplied, it's injected
 *  between the H1 title and the chronological records, and the frontmatter is
 *  marked with `starterAdded: true` so later listeners don't double-add. */
export async function regenerateMdFromJsonl(
  jsonlPath: string,
  starterBlock?: string,
): Promise<boolean> {
  const content = await buildMdFromJsonl(jsonlPath, starterBlock);
  if (content === null) return false;
  const mdPath = jsonlPath.replace(/\.jsonl$/, ".md");
  await fs.writeFile(mdPath, content, "utf8");
  if (starterBlock) {
    await updateFrontmatterFields(mdPath, { starterAdded: "true" });
  }
  return true;
}

/** Fetches and renders the thread starter block without touching the file.
 *  Used by the backfill flow so it can regenerate the MD in one pass. */
export async function renderThreadStarter(
  thread: ThreadChannel,
): Promise<string | null> {
  const starter = await thread.fetchStarterMessage().catch(() => null);
  if (!starter) return null;
  const parentName = thread.parent?.name ?? "";
  const label =
    `> 📍 *Mensaje inicial del hilo` +
    (parentName ? ` (desde #${parentName})` : "") +
    `*\n\n`;
  const rendered = renderCreate({
    id: starter.id,
    ts: starter.createdAt,
    nickname: starter.member?.nickname ?? null,
    globalName: starter.author.globalName ?? null,
    username: starter.author.username,
    content: starter.content ?? "",
    replyTo: starter.reference?.messageId ?? null,
    attachments: [...starter.attachments.values()].map((a) => ({
      name: a.name ?? null,
      contentType: a.contentType ?? null,
    })),
  });
  return label + rendered + "---\n\n";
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
