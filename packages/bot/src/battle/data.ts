import {
  parseArchetypeData,
  parseAbilityData,
  parseMoveData,
  PokemonType,
  type AbilityData,
  type MoveData,
  type ArchetypeData,
} from "@nul/shared";
import { getSheetData } from "../services/sheets.js";
import type { CharacterLite } from "./types.js";

export function rv(row: Record<string, unknown>, key: string): string {
  const found = Object.keys(row).find((k) => k.toLowerCase() === key.toLowerCase());
  const v = found ? row[found] : "";
  if (!v || typeof v === "object") return "";
  return String(v);
}

export function displayNameOf(c: CharacterLite): string {
  return c.superName || c.name;
}

export function characterTypes(c: CharacterLite): string[] {
  const t1 = PokemonType.parseFrom(c.type1)?.codeName;
  const t2 = PokemonType.parseFrom(c.type2)?.codeName;
  return [t1, t2].filter((t): t is string => !!t);
}

export async function loadCharacters(): Promise<CharacterLite[]> {
  const sheet = await getSheetData("CHARACTERS");
  return sheet.rows
    .map((row) => ({
      id:        rv(row as Record<string, unknown>, "id"),
      name:      rv(row as Record<string, unknown>, "name"),
      superName: rv(row as Record<string, unknown>, "supername"),
      discord:   rv(row as Record<string, unknown>, "discord"),
      archetype: rv(row as Record<string, unknown>, "archetype"),
      ability:   rv(row as Record<string, unknown>, "ability"),
      type1:     rv(row as Record<string, unknown>, "type1"),
      type2:     rv(row as Record<string, unknown>, "type2"),
      moveset:   rv(row as Record<string, unknown>, "moveset"),
    }))
    .filter((c) => c.id && c.name);
}

export async function findArchetypeRow(name: string): Promise<Record<string, unknown> | null> {
  if (!name) return null;
  const sheet = await getSheetData("ARCHETYPES");
  const row = sheet.rows.find(
    (r) => rv(r as Record<string, unknown>, "name").toLowerCase() === name.toLowerCase()
  );
  return (row as Record<string, unknown>) ?? null;
}

export async function getMaxHp(archetypeName: string): Promise<number> {
  const row = await findArchetypeRow(archetypeName);
  if (!row) return 0;
  const n = parseInt(parseArchetypeData(row).hp, 10);
  return isNaN(n) ? 0 : n;
}

export async function getSpd(archetypeName: string): Promise<number> {
  const row = await findArchetypeRow(archetypeName);
  if (!row) return 0;
  const n = parseInt(parseArchetypeData(row).spd, 10);
  return isNaN(n) ? 0 : n;
}

export async function loadMoves(): Promise<Map<string, MoveData>> {
  const [moveSheet, effectSheet] = await Promise.all([
    getSheetData("MOVES"),
    getSheetData("MOVE_EFFECTS"),
  ]);
  const effectsById = new Map<string, Record<string, unknown>[]>();
  for (const row of effectSheet.rows) {
    const id = rv(row as Record<string, unknown>, "moveid").toLowerCase();
    if (!id) continue;
    (effectsById.get(id) ?? effectsById.set(id, []).get(id)!).push(row as Record<string, unknown>);
  }
  const map = new Map<string, MoveData>();
  for (const row of moveSheet.rows) {
    const id = rv(row as Record<string, unknown>, "id").toLowerCase();
    if (!id) continue;
    map.set(id, parseMoveData(row as Record<string, unknown>, effectsById.get(id) ?? []));
  }
  return map;
}

export async function loadArchetypeMap(): Promise<Map<string, ArchetypeData>> {
  const sheet = await getSheetData("ARCHETYPES");
  const map = new Map<string, ArchetypeData>();
  for (const row of sheet.rows) {
    const parsed = parseArchetypeData(row as Record<string, unknown>);
    if (parsed.name) map.set(parsed.name.toLowerCase(), parsed);
  }
  return map;
}

export async function loadArchetypeSpdMap(): Promise<Map<string, number>> {
  const sheet = await getSheetData("ARCHETYPES");
  const map = new Map<string, number>();
  for (const row of sheet.rows) {
    const p = parseArchetypeData(row as Record<string, unknown>);
    if (!p.name) continue;
    const n = parseInt(p.spd, 10);
    map.set(p.name.toLowerCase(), isNaN(n) ? 0 : n);
  }
  return map;
}

export async function loadAbilities(): Promise<Map<string, AbilityData>> {
  const [abilitySheet, effectSheet, triggerSheet] = await Promise.all([
    getSheetData("ABILITIES"),
    getSheetData("EFFECTS"),
    getSheetData("ABILITY_TRIGGERS"),
  ]);

  const effectsById = new Map<string, Record<string, unknown>[]>();
  for (const row of effectSheet.rows) {
    const id = rv(row as Record<string, unknown>, "abilityid").toLowerCase();
    if (!id) continue;
    (effectsById.get(id) ?? effectsById.set(id, []).get(id)!).push(row as Record<string, unknown>);
  }

  const triggersById = new Map<string, Record<string, unknown>[]>();
  for (const row of triggerSheet.rows) {
    const id = rv(row as Record<string, unknown>, "abilityid").toLowerCase();
    if (!id) continue;
    (triggersById.get(id) ?? triggersById.set(id, []).get(id)!).push(row as Record<string, unknown>);
  }

  const abilities = new Map<string, AbilityData>();
  for (const row of abilitySheet.rows) {
    const id = rv(row as Record<string, unknown>, "id").toLowerCase();
    if (!id) continue;
    abilities.set(id, parseAbilityData(
      row as Record<string, unknown>,
      effectsById.get(id)  ?? [],
      triggersById.get(id) ?? [],
    ));
  }
  return abilities;
}
