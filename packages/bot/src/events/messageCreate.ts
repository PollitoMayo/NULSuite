import { Events, Message, MessageFlags } from "discord.js";
import { DICE_FEATURE, buildWrongChannelContainer, getCommandChannels } from "../services/commandChannels.js";
import { T } from "../texts.js";

/** Cuánto dura el aviso de "canal equivocado" de las tiradas antes de borrarse. */
const DICE_WARNING_TTL_MS = 10_000;

/**
 * Rollem-style dice + calculator listener. The message MUST start with a
 * valid expression (leading whitespace allowed) — hits mid-sentence are
 * ignored.
 *
 * Dice grammar:  (<repeat>#)?(<count>)?d<sides>(<+|-|*|/><number>)*
 *   d20               → implicit 1d20
 *   1d20              → one 20-sided die
 *   3d6+2             → three 6-sided dice plus 2
 *   1d20+10+2*3       → ((roll + 10) + 2) × 3
 *   2d6/2             → integer division (truncated)
 *   4#1d20+5          → roll 1d20+5 four times, each on its own line
 *   4#d20             → same as 4#1d20
 *
 * Calculator grammar:  r(<expr>)(<+|-|*|/><number>)*
 *   r(50-16)          → 34
 *   r(1+14+4)*2       → 38
 *   r(10/3)           → 3 (integer division)
 *
 * Operators apply left-to-right regardless of mathematical precedence — that
 * matches how dice bots like rollem evaluate modifier chains and keeps the
 * output predictable. Division is integer division (`Math.trunc`).
 *
 * Extra text in the same message (e.g. `1d20+5 ataque al orco`) is quoted on
 * the first line of the reply using Discord's `> ` syntax; the roll(s) follow.
 */

const DICE_RE = /\b(?:(\d{1,2})#)?(\d{1,3})?d(\d{1,5})((?:[+\-*/]\d{1,5})*)\b/gi;
const CALC_RE = /\br\(\s*(\d{1,5}(?:\s*[+\-*/]\s*\d{1,5})+)\s*\)((?:[+\-*/]\d{1,5})*)/gi;

const MAX_COUNT    = 100;
const MAX_SIDES    = 1000;
const MAX_MODIFIER = 10_000;
const MAX_MATCHES  = 10;
const MAX_REPEATS  = 20;

type OpSym = "+" | "-" | "*" | "/";
type Op    = { op: OpSym; n: number };

type Instance = { rolls: number[]; total: number };

type DiceUnit = {
  kind:       "dice";
  expression: string;
  repeat:     number;
  ops:        Op[];
  instances:  Instance[];
};

type CalcUnit = {
  kind:       "calc";
  expression: string;
  inner:      number;
  ops:        Op[];
  total:      number;
};

type Unit  = DiceUnit | CalcUnit;
type Match = { start: number; end: number; unit: Unit };

function rollOne(count: number, sides: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(1 + Math.floor(Math.random() * sides));
  return out;
}

/** Parses a `(±|*|/)N...` tail into an op list, preserving order. */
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

/** Evaluates an `N op N op N ...` inner expression left-to-right. Accepts
 *  whitespace around operators. Returns null if any `/0` is encountered or
 *  any operand exceeds `MAX_MODIFIER`. */
function evalInner(expr: string): number | null {
  const compact = expr.replace(/\s+/g, "");
  const nums    = compact.split(/[+\-*/]/).map((s) => parseInt(s, 10));
  const syms    = [...compact.matchAll(/[+\-*/]/g)].map((m) => m[0] as OpSym);
  if (nums.some((n) => Math.abs(n) > MAX_MODIFIER)) return null;

  let v = nums[0];
  for (let i = 0; i < syms.length; i++) {
    const op = syms[i];
    const n  = nums[i + 1];
    if (op === "/" && n === 0) return null;
    switch (op) {
      case "+": v += n; break;
      case "-": v -= n; break;
      case "*": v *= n; break;
      case "/": v = Math.trunc(v / n); break;
    }
  }
  return v;
}

function findDice(text: string): Match[] {
  const matches: Match[] = [];
  for (const match of text.matchAll(DICE_RE)) {
    if (match.index === undefined) continue;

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
      unit:  { kind: "dice", expression: match[0], repeat, ops, instances },
    });
  }
  return matches;
}

function findCalcs(text: string): Match[] {
  const matches: Match[] = [];
  for (const match of text.matchAll(CALC_RE)) {
    if (match.index === undefined) continue;

    const inner = evalInner(match[1]);
    if (inner === null) continue;

    const ops = parseOps(match[2] ?? "");
    if (ops.some((o) => o.n > MAX_MODIFIER)) continue;
    if (ops.some((o) => o.op === "/" && o.n === 0)) continue;

    matches.push({
      start: match.index,
      end:   match.index + match[0].length,
      unit:  {
        kind: "calc",
        expression: match[0],
        inner, ops,
        total: applyOps(inner, ops),
      },
    });
  }
  return matches;
}

/** Combines dice + calc matches, dedupes overlaps (keep whichever starts
 *  first, break ties by longer), and caps at MAX_MATCHES. */
function findUnits(text: string): Match[] {
  const all = [...findDice(text), ...findCalcs(text)].sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return (b.end - b.start) - (a.end - a.start);
  });

  const kept: Match[] = [];
  let cursor = -1;
  for (const m of all) {
    if (m.start < cursor) continue; // overlaps a kept match
    kept.push(m);
    cursor = m.end;
    if (kept.length >= MAX_MATCHES) break;
  }
  return kept;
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

function formatUnit(u: Unit): string {
  if (u.kind === "calc") {
    const opsLabel = formatOps(u.ops);
    if (!u.ops.length) {
      return `🧮 \`${u.expression}\` = **${u.total}**`;
    }
    return `🧮 \`${u.expression}\` → ${u.inner}${opsLabel} = **${u.total}**`;
  }

  const opsLabel = formatOps(u.ops);
  if (u.repeat === 1) {
    return `🎲 \`${u.expression}\` → ${formatInstance(u.instances[0], opsLabel)}`;
  }
  return [
    `🎲 \`${u.expression}\``,
    ...u.instances.map((inst) => `  → ${formatInstance(inst, opsLabel)}`),
  ].join("\n");
}

/** Removes every matched token from the original message content and returns
 *  the leftover text, trimmed and with runs of whitespace collapsed. Used to
 *  build the `> quoted content` line of the reply. */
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

    const matches = findUnits(message.content);
    if (!matches.length) return;

    // Require the first unit to sit at the start of the message (leading
    // whitespace allowed). Anything else is a mid-sentence hit and we don't
    // reply.
    const firstNonWs = message.content.search(/\S/);
    if (matches[0].start !== firstNonWs) return;

    // Canales asignados desde el panel (B.E.L.L → Eventos). Fuera de ellos
    // se avisa dónde se puede tirar; los hilos cuentan como su canal padre.
    const allowed = await getCommandChannels(message.guildId, DICE_FEATURE).catch((err) => {
      console.error("[Dice] Channel lookup failed:", err);
      return [] as string[];
    });
    if (allowed.length) {
      const parentId = message.channel.isThread() ? message.channel.parentId : null;
      if (!allowed.includes(message.channelId) && !(parentId && allowed.includes(parentId))) {
        // Un mensaje normal no admite respuestas efímeras: se avisa en el
        // canal y el aviso se borra solo a los pocos segundos.
        const warning = await message.reply({
          flags:           MessageFlags.IsComponentsV2,
          components:      [buildWrongChannelContainer(
            T.commands.wrongChannelDice(allowed),
            T.commands.selfDestruct(`<t:${Math.ceil((Date.now() + DICE_WARNING_TTL_MS) / 1000)}:R>`),
          )],
          allowedMentions: { parse: [], repliedUser: false },
        }).catch((err) => {
          console.error("[Dice] Failed to reply:", err);
          return null;
        });
        if (warning) setTimeout(() => void warning.delete().catch(() => null), DICE_WARNING_TTL_MS);
        return;
      }
    }

    const content = extractContent(message.content, matches);
    const rollLines = matches.map((m) => formatUnit(m.unit)).join("\n");
    const reply = content ? `${toQuote(content)}\n${rollLines}` : rollLines;

    await message.reply({
      content: reply,
      allowedMentions: { parse: [], repliedUser: false },
    }).catch((err) => {
      console.error("[Dice] Failed to reply:", err);
    });
  },
};
