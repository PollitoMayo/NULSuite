import { Events, Message } from "discord.js";

/**
 * Rollem-style dice listener. The message MUST start with a dice expression
 * (leading whitespace allowed) — expressions found mid-sentence are ignored.
 *
 * Grammar:  (<repeat>#)?(<count>)?d<sides>(<+|-|*|/><number>)*
 *   d20               → implicit 1d20
 *   1d20              → one 20-sided die
 *   3d6+2             → three 6-sided dice plus 2
 *   1d20+10+2*3       → ((roll + 10) + 2) × 3
 *   2d6/2             → integer division (truncated)
 *   4#1d20+5          → roll 1d20+5 four times, each on its own line
 *   4#d20             → same as 4#1d20
 *
 * Operators apply left-to-right regardless of mathematical precedence — that
 * matches how dice bots like rollem evaluate modifier chains and keeps the
 * output predictable. Division is integer division (`Math.trunc`).
 *
 * Extra text in the same message (e.g. `1d20+5 ataque al orco`) is quoted on
 * the first line of the reply using Discord's `> ` syntax; the roll(s) follow.
 */

const DICE_RE = /\b(?:(\d{1,2})#)?(\d{1,3})?d(\d{1,5})((?:[+\-*/]\d{1,5})*)\b/gi;

const MAX_COUNT    = 100;
const MAX_SIDES    = 1000;
const MAX_MODIFIER = 10_000;
const MAX_MATCHES  = 10;
const MAX_REPEATS  = 20;

type OpSym = "+" | "-" | "*" | "/";
type Op    = { op: OpSym; n: number };

type Instance = { rolls: number[]; total: number };

type Roll = {
  expression: string;
  repeat:     number;
  ops:        Op[];
  instances:  Instance[];
};

type Match = {
  start: number;
  end:   number;
  roll:  Roll;
};

function rollOne(count: number, sides: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(1 + Math.floor(Math.random() * sides));
  return out;
}

/** Parses the `(±|*|/)N...` tail into an op list, preserving order. */
function parseOps(tail: string): Op[] {
  const ops: Op[] = [];
  for (const m of tail.matchAll(/([+\-*/])(\d+)/g)) {
    ops.push({ op: m[1] as OpSym, n: parseInt(m[2], 10) });
  }
  return ops;
}

/** Applies ops left-to-right. Integer division via `Math.trunc`. */
function applyOps(start: number, ops: Op[]): number {
  let v = start;
  for (const o of ops) {
    switch (o.op) {
      case "+": v += o.n; break;
      case "-": v -= o.n; break;
      case "*": v *= o.n; break;
      case "/": v = Math.trunc(v / o.n); break;
    }
  }
  return v;
}

function findRolls(text: string): Match[] {
  const matches: Match[] = [];
  const seenAt = new Set<number>();

  for (const match of text.matchAll(DICE_RE)) {
    if (matches.length >= MAX_MATCHES) break;
    if (match.index === undefined)     continue;
    if (seenAt.has(match.index))       continue;
    seenAt.add(match.index);

    const repeat = match[1] ? parseInt(match[1], 10) : 1;
    const count  = match[2] ? parseInt(match[2], 10) : 1;
    const sides  = parseInt(match[3], 10);
    const ops    = parseOps(match[4] ?? "");

    if (repeat < 1 || repeat > MAX_REPEATS)  continue;
    if (count  <= 0 || count  > MAX_COUNT)   continue;
    if (sides  <= 1 || sides  > MAX_SIDES)   continue;
    if (ops.some((o) => o.n > MAX_MODIFIER)) continue;
    if (ops.some((o) => o.op === "/" && o.n === 0)) continue;

    const instances: Instance[] = [];
    for (let i = 0; i < repeat; i++) {
      const rolls = rollOne(count, sides);
      const sum   = rolls.reduce((a, b) => a + b, 0);
      instances.push({ rolls, total: applyOps(sum, ops) });
    }

    matches.push({
      start: match.index,
      end:   match.index + match[0].length,
      roll: { expression: match[0], repeat, ops, instances },
    });
  }

  return matches;
}

function formatOps(ops: Op[]): string {
  if (!ops.length) return "";
  return ops
    .map((o) => {
      const sym =
        o.op === "+" ? "+" :
        o.op === "-" ? "−" :
        o.op === "*" ? "×" : "÷";
      return ` ${sym} ${o.n}`;
    })
    .join("");
}

function formatInstance(inst: Instance, opsLabel: string): string {
  const rollsLabel = inst.rolls.length === 1 ? `[${inst.rolls[0]}]` : `[${inst.rolls.join(", ")}]`;
  return `${rollsLabel}${opsLabel} = **${inst.total}**`;
}

function formatRoll(r: Roll): string {
  const opsLabel = formatOps(r.ops);
  if (r.repeat === 1) {
    return `🎲 \`${r.expression}\` → ${formatInstance(r.instances[0], opsLabel)}`;
  }
  return [
    `🎲 \`${r.expression}\``,
    ...r.instances.map((inst) => `  → ${formatInstance(inst, opsLabel)}`),
  ].join("\n");
}

/** Removes every matched dice token from the original message content and
 *  returns the leftover text, trimmed and with runs of whitespace collapsed.
 *  Used to build the `> quoted content` line of the reply. */
function extractContent(text: string, matches: Match[]): string {
  if (!matches.length) return "";
  let cursor = 0;
  const parts: string[] = [];
  for (const m of matches) {
    parts.push(text.slice(cursor, m.start));
    cursor = m.end;
  }
  parts.push(text.slice(cursor));
  return parts
    .join(" ")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** Prefixes every non-empty line with `> ` so multi-line content renders as
 *  a proper Discord block quote. */
function toQuote(content: string): string {
  return content
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}

export const event = {
  name: Events.MessageCreate,
  once: false,
  async execute(message: Message) {
    if (message.author.bot)   return;
    if (!message.inGuild())   return;
    if (!message.content)     return;

    const matches = findRolls(message.content);
    if (!matches.length) return;

    // Require the first dice token to sit at the start of the message
    // (leading whitespace allowed). Anything else is a mid-sentence hit
    // and we don't reply.
    const firstNonWs = message.content.search(/\S/);
    if (matches[0].start !== firstNonWs) return;

    const content = extractContent(message.content, matches);
    const rollLines = matches.map((m) => formatRoll(m.roll)).join("\n");
    const reply = content ? `${toQuote(content)}\n${rollLines}` : rollLines;

    await message.reply({
      content: reply,
      allowedMentions: { parse: [], repliedUser: false },
    }).catch((err) => {
      console.error("[Dice] Failed to reply to dice roll:", err);
    });
  },
};
