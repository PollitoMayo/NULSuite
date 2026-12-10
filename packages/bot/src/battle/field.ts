import type { Embed } from "discord.js";
import { EFFECT_VALUE_LABELS, type AbilityEffectData, type MoveEffectData } from "@nul/shared";
import {
  ROUND_FIELD, INIT_FIELD, PENDING_INIT_FIELD, WEATHER_FIELD, TERRAIN_FIELD,
  FIELD_ENTRY_RE,
} from "./constants.js";
import type { FieldEntry } from "./types.js";

// -------- Embed field getters --------

export function getRound(embed: Embed | null | undefined): number {
  if (!embed) return 0;
  const field = embed.fields.find((f) => f.name === ROUND_FIELD);
  const n = parseInt(field?.value ?? "0", 10);
  return isNaN(n) ? 0 : n;
}

export function getInitiativeField(embed: Embed | null | undefined): string | undefined {
  return embed?.fields.find((f) => f.name === INIT_FIELD)?.value;
}

export function getPendingInitField(embed: Embed | null | undefined): string | undefined {
  return embed?.fields.find((f) => f.name === PENDING_INIT_FIELD)?.value;
}

// -------- Weather / terrain --------
// Field value format: "VALUE · N turnos restantes (Label)"

export function parseFieldEntry(raw: string | undefined): FieldEntry | null {
  if (!raw) return null;
  const m = raw.trim().match(FIELD_ENTRY_RE);
  if (!m) return null;
  const turnsLeft = parseInt(m[2], 10);
  if (isNaN(turnsLeft)) return null;
  return { value: m[1].toUpperCase(), turnsLeft };
}

export function buildFieldEntry(value: string, turnsLeft: number): string {
  const label = EFFECT_VALUE_LABELS[value] ?? value;
  return `${value} · ${turnsLeft} turno${turnsLeft === 1 ? "" : "s"} restante${turnsLeft === 1 ? "" : "s"} (${label})`;
}

export function getWeather(embed: Embed | null | undefined): FieldEntry | null {
  return parseFieldEntry(embed?.fields.find((f) => f.name === WEATHER_FIELD)?.value);
}

export function getTerrain(embed: Embed | null | undefined): FieldEntry | null {
  return parseFieldEntry(embed?.fields.find((f) => f.name === TERRAIN_FIELD)?.value);
}

/** Types immune to weather damage (Rock/Ground/Steel for sandstorm; Ice for hail-family). */
export const WEATHER_IMMUNE_TYPES: Record<string, string[]> = {
  SANDSTORM:    ["rock", "ground", "steel"],
  HAIL:         ["ice"],
  BLIZZARD:     ["ice"],
  DIAMOND_DUST: ["ice"],
};

/**
 * Extracts { weather?, terrain? } set requests from a list of ability/move effects.
 * Later effects override earlier ones (last-wins semantics).
 */
export function extractFieldSetters(
  effects: AbilityEffectData[] | MoveEffectData[],
): { weather?: string; terrain?: string } {
  let weather: string | undefined;
  let terrain: string | undefined;
  for (const ef of effects) {
    const cat = ef.category?.toUpperCase();
    if (!ef.value) continue;
    if (cat === "FIELD_WEATHER") weather = ef.value.toUpperCase();
    else if (cat === "FIELD_STATUS") terrain = ef.value.toUpperCase();
  }
  return { weather, terrain };
}
