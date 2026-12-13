import { EmbedBuilder } from "discord.js";
import {
  ACTIVE_MARKER,
  EMBED_TITLE, EMPTY_HINT, INIT_FIELD, ROUND_FIELD, WEATHER_FIELD, TERRAIN_FIELD,
  participantsFieldName, sidesDescription,
  type Side,
} from "./constants.js";
import { buildParticipantLine, isConditionToken } from "./participant.js";
import { STATUS_COOLDOWN_TOKEN } from "./conditions.js";
import { labelsOf } from "../db/battles.js";
import type { Battle, BattleParticipant, StatModifiers } from "../db/schema.js";

/** Strips internal-only tokens (STATUS_COOLDOWN) and the `:N` age/counter suffix
 *  so the participant line shows just human-readable condition bases. */
function cleanConditionsForDisplay(conditions: string[]): string[] {
  const out: string[] = [];
  for (const c of conditions) {
    if (isConditionToken(c, STATUS_COOLDOWN_TOKEN)) continue;
    out.push(c.split(":")[0]);
  }
  return out;
}

function tokensFromStatModifiers(mods: StatModifiers): string[] {
  const out: string[] = [];
  const entries: Array<[keyof StatModifiers, string]> = [
    ["atk", "ATK"], ["def", "DEF"], ["spAtk", "SP.ATK"],
    ["spDef", "SP.DEF"], ["spd", "SPD"],
  ];
  for (const [key, label] of entries) {
    const v = mods[key];
    if (v !== 0) out.push(`${label}${v > 0 ? "+" : ""}${v}`);
  }
  return out;
}

function buildInitiativeFieldFromDb(
  participants:         BattleParticipant[],
  currentParticipantId: string | null,
): string | null {
  const withInit = participants.filter((p) => p.initiative !== null);
  if (withInit.length === 0) return null;
  const sorted = [...withInit].sort((a, b) => (b.initiative ?? 0) - (a.initiative ?? 0));
  return sorted
    .map((p, i) => {
      const active = p.id === currentParticipantId ? `${ACTIVE_MARKER} ` : "";
      return `${i + 1}. ${active}[<@${p.userId}>] **${p.displayName}** — ${p.initiative}`;
    })
    .join("\n");
}

/**
 * Renders the battle embed deterministically from DB state. Keeps the field
 * naming, participant line format, and description shape identical to what
 * the pre-DB flow produced, so legacy readers (getAllParticipantLines,
 * parseSidesDescription, parsers of the Iniciativa field) keep working.
 */
export function renderBattleEmbed(battle: Battle, participants: BattleParticipant[]): EmbedBuilder {
  const bySide: Record<Side, string[]> = { A: [], B: [] };
  for (const p of participants) {
    const effects = [...tokensFromStatModifiers(p.statModifiers), ...cleanConditionsForDisplay(p.conditions)];
    bySide[p.side as Side].push(
      buildParticipantLine({
        side:        p.side as Side,
        userId:      p.userId,
        name:        p.displayName,
        currentHp:   p.hp,
        maxHp:       p.maxHp,
        characterId: p.characterId,
        effects,
        escaped:     p.status === "ESCAPED",
      }),
    );
  }

  // Strip the [A]/[B] prefix on the way out — the field name already carries the side.
  const stripPrefix = (line: string): string => line.replace(/^\[[AB]\]\s+/, "");
  const aValue = bySide.A.length > 0 ? bySide.A.map(stripPrefix).join("\n") : EMPTY_HINT;
  const bValue = bySide.B.length > 0 ? bySide.B.map(stripPrefix).join("\n") : EMPTY_HINT;

  const labels = labelsOf(battle);
  const builder = new EmbedBuilder()
    .setTitle(EMBED_TITLE)
    .setDescription(sidesDescription(labels.a, labels.b))
    .setColor("#ed4245")
    .addFields({ name: ROUND_FIELD, value: String(battle.round), inline: true });

  if (battle.activeEffect.weather) {
    builder.addFields({ name: WEATHER_FIELD, value: battle.activeEffect.weather, inline: true });
  }
  if (battle.activeEffect.terrain) {
    builder.addFields({ name: TERRAIN_FIELD, value: battle.activeEffect.terrain, inline: true });
  }

  const initValue = buildInitiativeFieldFromDb(participants, battle.currentParticipantId);
  if (initValue) builder.addFields({ name: INIT_FIELD, value: initValue });

  builder.addFields(
    { name: participantsFieldName(labels.a), value: aValue },
    { name: participantsFieldName(labels.b), value: bValue },
  );

  return builder;
}
