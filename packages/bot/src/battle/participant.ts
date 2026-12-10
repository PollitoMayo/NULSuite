import type { Embed } from "discord.js";
import {
  EMPTY_HINT, FORMAT_HINT, ESCAPED_MARKER,
  PARTICIPANT_LINE_RE, PARTICIPANT_LINE_HP_RE,
  PARTICIPANTS_LEGACY,
  parseSidesDescription, participantsFieldName,
  SIDE_A, SIDE_B, type Side,
} from "./constants.js";
import type { ParticipantFields, ParticipantParsed } from "./types.js";

// -------- Condition token helpers (support optional :N counter suffix) --------

export function isConditionToken(token: string, condition: string): boolean {
  return token === condition || token.startsWith(condition + ":");
}

export function hasCondition(effects: string[], condition: string): boolean {
  return effects.some((t) => isConditionToken(t, condition));
}

export function getConditionCounter(effects: string[], condition: string): number {
  const token = effects.find((t) => isConditionToken(t, condition));
  if (!token) return 0;
  const parts = token.split(":");
  if (parts.length < 2) return 1;
  const n = parseInt(parts[1], 10);
  return isNaN(n) ? 1 : n;
}

export function removeCondition(effects: string[], condition: string): string[] {
  return effects.filter((t) => !isConditionToken(t, condition));
}

// -------- Line parsing / building --------

export function hasEscapedMarker(line: string): boolean {
  return line.trimEnd().endsWith(ESCAPED_MARKER);
}

export function parseParticipantLine(line: string): ParticipantParsed | null {
  const m = line.match(PARTICIPANT_LINE_HP_RE);
  if (!m) return null;
  const side    = (m[1] as Side | undefined) ?? null;
  const escaped = hasEscapedMarker(line);
  // Effects: everything between " — " and the (optional) " [Escapó]" suffix.
  let effects: string[] = [];
  const trimmed = escaped
    ? line.trimEnd().slice(0, -ESCAPED_MARKER.length).trimEnd()
    : line.trimEnd();
  const dashIdx = trimmed.indexOf(" — ");
  if (dashIdx !== -1) {
    effects = trimmed.slice(dashIdx + 3).split(",").map((s) => s.trim()).filter(Boolean);
  }
  return {
    side,
    userId:      m[2],
    name:        m[3],
    currentHp:   parseInt(m[4], 10),
    maxHp:       parseInt(m[5], 10),
    characterId: m[6] ?? null,
    effects,
    escaped,
    raw:         line,
  };
}

export function buildParticipantLine(f: ParticipantFields): string {
  const sidePrefix    = f.side ? `[${f.side}] ` : "";
  const idSuffix      = f.characterId ? ` [#${f.characterId}]` : "";
  const effectsSuffix = f.effects && f.effects.length > 0 ? ` — ${f.effects.join(", ")}` : "";
  const escapedSuffix = f.escaped ? ` ${ESCAPED_MARKER}` : "";
  return `${sidePrefix}[<@${f.userId}>] **${f.name}**(${f.currentHp}/${f.maxHp})${idSuffix}${effectsSuffix}${escapedSuffix}`;
}

export function participantLine(
  discordId: string,
  name: string,
  hp: number,
  characterId: string,
  effects: string[] = [],
  side: Side | null = null,
): string {
  return buildParticipantLine({
    side, userId: discordId, name, currentHp: hp, maxHp: hp, characterId, effects,
  });
}

// -------- Line mutators --------

export function withEscapedMarker(line: string): string {
  if (hasEscapedMarker(line)) return line;
  const p = parseParticipantLine(line);
  if (!p) return `${line.trimEnd()} ${ESCAPED_MARKER}`; // fallback for legacy lines
  return buildParticipantLine({ ...p, escaped: true });
}

export function updateLineSide(line: string, side: Side): string {
  const p = parseParticipantLine(line);
  if (!p) return line;
  return buildParticipantLine({ ...p, side });
}

export function updateLineHp(line: string, newCurrentHp: number): string {
  const p = parseParticipantLine(line);
  if (!p) return line;
  return buildParticipantLine({ ...p, currentHp: newCurrentHp });
}

export function addEffectsToLine(line: string, tokens: string[]): string {
  if (tokens.length === 0) return line;
  const p = parseParticipantLine(line);
  if (!p) return line;
  const merged = [...p.effects];
  for (const t of tokens) {
    if (!merged.includes(t)) merged.push(t);
  }
  return buildParticipantLine({ ...p, effects: merged });
}

export function removeEffectsFromLine(line: string, conditionBases: string[]): string {
  if (conditionBases.length === 0) return line;
  const p = parseParticipantLine(line);
  if (!p) return line;
  const remaining = p.effects.filter((e) => !conditionBases.some((c) => isConditionToken(e, c)));
  return buildParticipantLine({ ...p, effects: remaining });
}

export function setConditionCounterOnLine(line: string, base: string, newN: number): string {
  const p = parseParticipantLine(line);
  if (!p) return line;
  const without = p.effects.filter((e) => !isConditionToken(e, base));
  return buildParticipantLine({ ...p, effects: [...without, `${base}:${newN}`] });
}

// -------- Small utilities --------

export function keyOf(userId: string, name: string): string {
  return `${userId}:${name.toLowerCase()}`;
}

export function isParticipantOut(p: ParticipantParsed): boolean {
  return p.escaped || p.currentHp <= 0;
}

export function stripSidePrefix(line: string): string {
  return line.replace(/^\[[AB]\]\s+/, "");
}

// -------- Side balancing --------

export function pickBalancedSide(existingLines: string[]): Side {
  let a = 0, b = 0;
  for (const line of existingLines) {
    const p = parseParticipantLine(line);
    if (!p) continue;
    if (p.side === SIDE_A) a++;
    else if (p.side === SIDE_B) b++;
  }
  if (a < b) return SIDE_A;
  if (b < a) return SIDE_B;
  return Math.random() < 0.5 ? SIDE_A : SIDE_B;
}

// -------- Aggregate participant reader (per-side + legacy fields) --------

/**
 * Reads participant lines from the new per-side fields (Lado A / Lado B), and
 * falls back to the legacy single "Participantes" field for battles started
 * before the split. Lines from per-side fields don't carry a side prefix on
 * disk — we prepend `[A]`/`[B]` in memory so the rest of the code keeps
 * treating `parseParticipantLine(line).side` as authoritative.
 */
export function getAllParticipantLines(embed: Embed | null | undefined): string[] {
  if (!embed) return [];
  const labels = parseSidesDescription(embed.description);
  const out: string[] = [];
  const readField = (name: string, prefix: string | null): void => {
    const raw = embed.fields.find((f) => f.name === name)?.value;
    if (!raw) return;
    for (const rawLine of raw.split("\n").map((l) => l.trim()).filter(Boolean)) {
      if (rawLine === EMPTY_HINT || rawLine === FORMAT_HINT || rawLine.startsWith("`[")) continue;
      const candidate = prefix && !rawLine.startsWith("[A]") && !rawLine.startsWith("[B]")
        ? `${prefix} ${rawLine}`
        : rawLine;
      if (PARTICIPANT_LINE_RE.test(candidate)) out.push(candidate);
    }
  };
  readField(participantsFieldName(labels.a), "[A]");
  readField(participantsFieldName(labels.b), "[B]");
  readField(PARTICIPANTS_LEGACY, null); // legacy lines already have prefixes
  return out;
}

/**
 * Splits prefixed lines by side and produces the two per-side field values.
 * Prefixes are stripped on the way out (the field name already conveys side).
 * Legacy/side-less lines fall into a third "sin lado" bucket for visibility.
 */
export function buildParticipantSideFields(lines: string[]): { a: string; b: string; orphans: string[] } {
  const a: string[] = [];
  const b: string[] = [];
  const orphans: string[] = [];
  for (const line of lines) {
    const p = parseParticipantLine(line);
    if (!p) continue;
    const stripped = stripSidePrefix(line);
    if      (p.side === SIDE_A) a.push(stripped);
    else if (p.side === SIDE_B) b.push(stripped);
    else                        orphans.push(stripped);
  }
  return {
    a:       a.length > 0 ? a.join("\n") : EMPTY_HINT,
    b:       b.length > 0 ? b.join("\n") : EMPTY_HINT,
    orphans,
  };
}
