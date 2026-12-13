import { EFFECT_VALUE_LABELS, type AbilityEffectData } from "@nul/shared";
import type { InitEntry, ParticipantParsed, CharacterLite } from "./types.js";
import { addEffectsToLine, hasCondition, isConditionToken, keyOf, parseParticipantLine } from "./participant.js";
import { extractFieldSetters } from "./field.js";
import { loadAbilities, displayNameOf } from "./data.js";
import {
  CONDITION_LABELS,
  isMainStatus,
  isVolatileEffect,
  withInitialAge,
  statusCooldownRemaining,
  canApplyVolatile,
  rollVolatileDuration,
  volatileTokenWithDuration,
} from "./conditions.js";
import { T } from "../texts.js";
import type { BattleChannel } from "./embed.js";

/** Effect categories whose value stacks as a text token on the participant line. */
export function shouldApplyToken(category: string | undefined): boolean {
  const c = category?.toUpperCase();
  if (c === "CURE" || c === "FIELD_STATUS" || c === "FIELD_WEATHER" || c === "MECHANIC") return false;
  return true;
}

export function shortEffectLabel(ef: AbilityEffectData): string {
  const key = (ef.value ?? "").toUpperCase();
  return EFFECT_VALUE_LABELS[key] ?? ef.value ?? "?";
}

export function resolveTargets(
  all: ParticipantParsed[],
  caster: ParticipantParsed,
  subject: string | undefined,
): ParticipantParsed[] {
  const s = (subject ?? "").toUpperCase();
  const alive = (p: ParticipantParsed) => !p.escaped && p.currentHp > 0;
  const others = all.filter(alive);
  const casterKey = keyOf(caster.userId, caster.name);
  const notCaster = (p: ParticipantParsed) => keyOf(p.userId, p.name) !== casterKey;
  const isSameSide = (p: ParticipantParsed) => caster.side !== null && p.side === caster.side;
  const isEnemy    = (p: ParticipantParsed) => caster.side !== null && p.side !== null && p.side !== caster.side;
  const pickOne = (list: ParticipantParsed[]) =>
    list.length > 0 ? [list[Math.floor(Math.random() * list.length)]] : [];

  switch (s) {
    case "SELF":       return [caster];
    case "ALLY":       return others.filter((p) => notCaster(p) && isSameSide(p)).slice(0, 1);
    case "ALLY_ALL":   return others.filter((p) => notCaster(p) && isSameSide(p));
    case "ALLY_ANY":   return pickOne(others.filter((p) => notCaster(p) && isSameSide(p)));
    case "ENEMY":
    case "TARGET":     // per game rule: passive/battle-start TARGET → ENEMY_ANY
    case "ENEMY_ANY":  return pickOne(others.filter(isEnemy));
    case "ENEMY_ALL":  return others.filter(isEnemy);
    case "ALL":        return others.filter(notCaster);
    case "ANY":        return pickOne(others.filter(notCaster));
    default:           return [];
  }
}

/**
 * Executes each participant's ability effects (in initiative order) for the
 * given triggers. Applies effect tokens to targets and posts a public message
 * per ability. Returns the mutated participant lines so the caller can persist
 * them on the embed. Also reports any weather/terrain setter requested by an
 * ability effect (last-wins across abilities).
 */
export async function executeAbilityTriggers(
  channel: BattleChannel,
  order: InitEntry[],
  participantLines: string[],
  chars: CharacterLite[],
  events: string[],
): Promise<{ updatedLines: string[]; changed: boolean; setWeather?: string; setTerrain?: string }> {
  const abilities  = await loadAbilities();
  const charById   = new Map(chars.map((c) => [c.id, c]));
  const charByName = new Map(chars.map((c) => [displayNameOf(c).toLowerCase(), c]));
  const wanted     = new Set(events.map((e) => e.toUpperCase()));

  interface Working { parsed: ParticipantParsed; newEffects: string[]; index: number; }
  const working: Working[] = [];
  const passthrough: { index: number; raw: string }[] = [];
  participantLines.forEach((line, index) => {
    const parsed = parseParticipantLine(line);
    if (parsed) working.push({ parsed, newEffects: [], index });
    else        passthrough.push({ index, raw: line });
  });
  const workingByKey = new Map(working.map((w) => [keyOf(w.parsed.userId, w.parsed.name), w]));
  const allParsed = working.map((w) => w.parsed);

  let changed = false;
  let setWeather: string | undefined;
  let setTerrain: string | undefined;

  for (const entry of order) {
    const casterW = workingByKey.get(keyOf(entry.userId, entry.name));
    if (!casterW) continue;
    const caster = casterW.parsed;
    const cid    = caster.characterId;
    const c      = cid ? charById.get(cid) : charByName.get(caster.name.toLowerCase());
    const abilityId = c?.ability?.toLowerCase();
    if (!abilityId) continue;
    const ability = abilities.get(abilityId);
    if (!ability) continue;
    if (!ability.triggers.some((t) => wanted.has((t.event ?? "").toUpperCase()))) continue;

    const grouped = new Map<string, { targets: ParticipantParsed[]; labels: string[] }>();

    const fieldSet = extractFieldSetters(ability.effects);
    if (fieldSet.weather) setWeather = fieldSet.weather;
    if (fieldSet.terrain) setTerrain = fieldSet.terrain;

    for (const ef of ability.effects) {
      const targets = resolveTargets(allParsed, caster, ef.subject);
      const label   = shortEffectLabel(ef);
      const gKey    = targets.map((t) => keyOf(t.userId, t.name)).sort().join("|") || "__none__";
      if (!grouped.has(gKey)) grouped.set(gKey, { targets, labels: [] });
      grouped.get(gKey)!.labels.push(label);

      if (shouldApplyToken(ef.category) && ef.value) {
        const base = ef.value;
        for (const t of targets) {
          const w = workingByKey.get(keyOf(t.userId, t.name));
          if (!w) continue;
          const already = hasCondition(w.parsed.effects, base) ||
                          w.newEffects.some((n) => isConditionToken(n, base));
          if (already) continue;
          // Combine persisted + just-added effects so stacked ability triggers
          // in the same pass can't bypass a fresh cooldown or volatile cap.
          const combined = [...w.parsed.effects, ...w.newEffects];
          if (isMainStatus(base) && statusCooldownRemaining(combined) > 0) {
            const label = CONDITION_LABELS[base] ?? base.toLowerCase().replace(/_/g, " ");
            await channel.send({
              content: T.battle.attack.statusCooldownBlock(t.name, label, statusCooldownRemaining(combined)),
            });
            continue;
          }
          if (isVolatileEffect(base) && !canApplyVolatile(combined, base)) {
            const label = CONDITION_LABELS[base] ?? base.toLowerCase().replace(/_/g, " ");
            await channel.send({
              content: T.battle.conditions.volatileStackFull(t.name, label),
            });
            continue;
          }
          const tok = base === "CONFUSED"
            ? volatileTokenWithDuration("CONFUSED", rollVolatileDuration("CONFUSED"))
            : withInitialAge(base);
          w.newEffects.push(tok);
          changed = true;
        }
      }
    }

    const header = T.battle.ability.activated(ability.name, caster.name);
    if (grouped.size === 0) {
      await channel.send({ content: header });
      continue;
    }
    const chunks: string[] = [];
    for (const { targets, labels } of grouped.values()) {
      const list = labels.join(", ");
      if (targets.length === 0) {
        chunks.push(list);
      } else {
        const names = targets.map((t) => `**${t.name}**`).join(", ");
        chunks.push(
          targets.length === 1
            ? T.battle.ability.receivesOne(names, list)
            : T.battle.ability.receivesMany(names, list),
        );
      }
    }
    const body = grouped.size === 1
      ? ` ${chunks[0]}`
      : `\n${chunks.map((c) => `› ${c}`).join("\n")}`;
    await channel.send({ content: `${header}${body}` });
  }

  const rebuilt: string[] = new Array(participantLines.length);
  for (const w of working) {
    rebuilt[w.index] = w.newEffects.length > 0 ? addEffectsToLine(w.parsed.raw, w.newEffects) : w.parsed.raw;
  }
  for (const p of passthrough) rebuilt[p.index] = p.raw;
  return { updatedLines: rebuilt, changed, setWeather, setTerrain };
}
