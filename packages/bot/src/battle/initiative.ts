import { ACTIVE_MARKER, INIT_LINE_FINAL_RE, INIT_LINE_ROLLING_RE, MAX_TIEBREAK_ATTEMPTS } from "./constants.js";
import type { Embed } from "discord.js";
import type { InitEntry, ParticipantParsed } from "./types.js";
import type { CharacterLite } from "./types.js";
import { hasEscapedMarker, keyOf, parseParticipantLine } from "./participant.js";
import { getInitiativeField, getPendingInitField } from "./field.js";
import { loadArchetypeSpdMap, loadCharacters, displayNameOf } from "./data.js";
import { rollD20 } from "./dice.js";
import { T } from "../texts.js";

export function extractInitEntries(field: string | undefined): InitEntry[] {
  if (!field) return [];
  const out: InitEntry[] = [];
  for (const line of field.split("\n").map((l) => l.trim())) {
    const fin = line.match(INIT_LINE_FINAL_RE);
    if (fin) {
      out.push({ userId: fin[2], name: fin[3], initiative: parseInt(fin[4], 10) });
      continue;
    }
    const rol = line.match(INIT_LINE_ROLLING_RE);
    if (rol) {
      out.push({ userId: rol[1], name: rol[2], initiative: parseInt(rol[3], 10) });
    }
  }
  return out;
}

export function buildInitiativeField(entries: InitEntry[], finalized: boolean, activeIndex = 0): string {
  const sorted = [...entries].sort((a, b) => b.initiative - a.initiative);
  return sorted.map((e, i) => {
    if (!finalized) return `[<@${e.userId}>] **${e.name}** — ${e.initiative}`;
    const active = i === activeIndex ? `${ACTIVE_MARKER} ` : "";
    return `${i + 1}. ${active}[<@${e.userId}>] **${e.name}** — ${e.initiative}`;
  }).join("\n");
}

export function extractAllInitiativeKeys(embed: Embed | null | undefined): Set<string> {
  const main    = extractInitEntries(getInitiativeField(embed));
  const pending = extractInitEntries(getPendingInitField(embed));
  return new Set([
    ...main.map((e) => keyOf(e.userId, e.name)),
    ...pending.map((e) => keyOf(e.userId, e.name)),
  ]);
}

/**
 * True when every non-escaped participant has an initiative entry AND there
 * are at least two participants — a battle needs opponents to begin.
 */
export function isInitiativeComplete(participantLines: string[], entries: InitEntry[]): boolean {
  const pendingKeys = new Set(
    participantLines
      .filter((l) => !hasEscapedMarker(l))
      .map((l) => parseParticipantLine(l))
      .filter((p): p is ParticipantParsed => !!p)
      .map((p) => keyOf(p.userId, p.name)),
  );
  if (pendingKeys.size < 2) return false;
  const rolledKeys = new Set(entries.map((e) => keyOf(e.userId, e.name)));
  return [...pendingKeys].every((k) => rolledKeys.has(k));
}

export function currentActiveIndex(entries: InitEntry[], initField: string | undefined): number {
  if (!initField) return 0;
  const sorted = [...entries].sort((a, b) => b.initiative - a.initiative);
  const lines = initField.split("\n").map((l) => l.trim());
  const activeLine = lines.find((l) => l.includes(ACTIVE_MARKER));
  if (!activeLine) return 0;
  const m = activeLine.match(INIT_LINE_FINAL_RE);
  if (!m) return 0;
  const userId = m[2];
  const name   = m[3].toLowerCase();
  return sorted.findIndex((e) => e.userId === userId && e.name.toLowerCase() === name);
}

export function advanceActiveIndex(
  entries: InitEntry[],
  currentIdx: number,
  participantLines: string[],
): { nextIndex: number; wrapped: boolean } {
  const sorted = [...entries].sort((a, b) => b.initiative - a.initiative);
  const total  = sorted.length;
  if (total === 0) return { nextIndex: 0, wrapped: false };
  const isAlive = (e: InitEntry): boolean => {
    const line = participantLines.find((l) => {
      const p = parseParticipantLine(l);
      return p && p.userId === e.userId && p.name.toLowerCase() === e.name.toLowerCase();
    });
    const p = line ? parseParticipantLine(line) : null;
    return !!p && !p.escaped && p.currentHp > 0;
  };
  for (let i = 1; i <= total; i++) {
    const candidate = (currentIdx + i) % total;
    if (isAlive(sorted[candidate])) {
      return { nextIndex: candidate, wrapped: candidate <= currentIdx };
    }
  }
  return { nextIndex: currentIdx, wrapped: false };
}

/**
 * Merges Iniciativa pendiente into the finalized Iniciativa list. Pending
 * entries that collide with an existing/finalized value or another pending
 * value get rerolled (only the pending ones) until every value is unique.
 */
export async function mergePendingInitiatives(
  finalized: InitEntry[],
  pending: InitEntry[],
  participantLines: string[],
): Promise<{ merged: InitEntry[]; rerollLog: string[] }> {
  if (pending.length === 0) return { merged: finalized, rerollLog: [] };

  const chars   = await loadCharacters();
  const spdMap  = await loadArchetypeSpdMap();
  const charById   = new Map(chars.map((c: CharacterLite) => [c.id, c]));
  const charByName = new Map(chars.map((c: CharacterLite) => [displayNameOf(c).toLowerCase(), c]));
  const lineIdByKey = new Map<string, string | null>();
  for (const line of participantLines) {
    const p = parseParticipantLine(line);
    if (!p) continue;
    lineIdByKey.set(keyOf(p.userId, p.name), p.characterId);
  }
  const spdFor = (e: InitEntry): number => {
    const id = lineIdByKey.get(keyOf(e.userId, e.name));
    const c  = id ? charById.get(id) : charByName.get(e.name.toLowerCase());
    return c ? (spdMap.get(c.archetype.toLowerCase()) ?? 0) : 0;
  };

  const pendingCopy = pending.map((e) => ({ ...e }));
  const rerollLog: string[] = [];
  const existingValues = new Set(finalized.map((e) => e.initiative));

  for (let attempt = 0; attempt < MAX_TIEBREAK_ATTEMPTS; attempt++) {
    const pendingByValue = new Map<number, number[]>();
    pendingCopy.forEach((e, i) => {
      const arr = pendingByValue.get(e.initiative) ?? [];
      arr.push(i);
      pendingByValue.set(e.initiative, arr);
    });

    let rerolled = false;
    for (const [value, idxs] of pendingByValue) {
      const collidesExisting = existingValues.has(value);
      const collidesPending  = idxs.length > 1;
      if (!collidesExisting && !collidesPending) continue;
      rerolled = true;
      const rerolls: string[] = [];
      for (const i of idxs) {
        const e   = pendingCopy[i];
        const spd = spdFor(e);
        const r   = rollD20();
        const t   = r + spd;
        rerolls.push(`**${e.name}** [${r}]🎲+${spd}=${t}`);
        pendingCopy[i] = { ...e, initiative: t };
      }
      rerollLog.push(T.battle.flow.initiativeTie(value, rerolls.join(" · ")));
    }
    if (!rerolled) break;
  }

  const merged = [...finalized, ...pendingCopy].sort((a, b) => b.initiative - a.initiative);
  return { merged, rerollLog };
}
