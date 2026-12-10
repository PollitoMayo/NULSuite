import { EFFECT_VALUE_LABELS } from "@nul/shared";
import { WEATHER_DMG_FRACTION } from "./constants.js";
import { rollDice } from "./dice.js";
import { hasCondition, getConditionCounter } from "./participant.js";
import { characterTypes } from "./data.js";
import { WEATHER_IMMUNE_TYPES } from "./field.js";
import type { ConditionCheckResult, ParticipantParsed, TurnContext } from "./types.js";

// -------- Condition (status effect) checks at turn start --------
// User-provided rules:
//   BRN: 1d4 damage (ATK -2 handled by statDeltaFromEffects). No save.
//   PSN: 1d4 damage. No save.
//   TOX: N × d4 damage each turn, N++ on failed save; 1d10 ≥ 8 cures.
//   FRB: 1d4 damage + SP.ATK -2. No save.
//   FRZ: 1d10 ≥ 8 acts + defrosts. On fail, skip turn.
//   PAR: SPD -2 + 1d10 ≥ 4 acts. On fail, skip turn.
//   SLP: 1d10 ≥ 8 acts + cures. On fail, skip turn.
//   SLEEPY: 1d10 ≥ 6 to stay awake; on fail becomes SLEEP.
//   CURSED: 1/4 of max HP dmg.
//   FLINCHED: skip + auto-remove.

export const CONDITION_LABELS: Record<string, string> = {
  BURNED:         "quemado",
  POISONED:       "envenenado",
  BADLY_POISONED: "envenenado gravemente",
  FROZEN:         "congelado",
  PARALYZED:      "paralizado",
  SLEEP:          "dormido",
  SLEEPY:         "somnoliento",
  FROSTBITE:      "helado",
  CURSED:         "maldito",
  FLINCHED:       "amedrentado",
};

export const CONDITION_SHORT_CODES: Record<string, string> = {
  BURNED:         "BRN",
  POISONED:       "PSD",
  BADLY_POISONED: "TOX",
  FROZEN:         "FRZ",
  PARALYZED:      "PAR",
  SLEEP:          "SLP",
  SLEEPY:         "SLY",
  FROSTBITE:      "FRB",
  CURSED:         "CRS",
  FLINCHED:       "FLN",
};

export function runConditionChecks(
  participant: ParticipantParsed,
  ctx: TurnContext = {},
  prerolled?: Record<string, number[]>,
): ConditionCheckResult {
  const messages: string[] = [];
  const toRemove: string[] = [];
  const toAdd: string[]    = [];
  const counterUpdates: { base: string; newN: number }[] = [];
  const ccRolls: Record<string, number[]> = {};
  const hpDamages: number[] = [];
  let hpDelta = 0;
  let canAct  = true;
  let blockingReason: string | undefined;

  const has = (base: string) => hasCondition(participant.effects, base);
  const label = (base: string) => CONDITION_LABELS[base] ?? base.toLowerCase();

  /** Consumes one pre-rolled value for `condition` if available; otherwise rolls fresh.
   *  Each call appends to ccRolls[condition] in order so a later replay is deterministic. */
  const roll = (condition: string, faces: number, count = 1): number => {
    const idx      = ccRolls[condition]?.length ?? 0;
    const existing = prerolled?.[condition];
    const value    = existing && idx < existing.length
      ? existing[idx]
      : rollDice(faces, count).total;
    (ccRolls[condition] ??= []).push(value);
    return value;
  };

  const damageLine = (base: string, roll: number, dice: string) =>
    `⚠️ **${participant.name}** está ${label(base)}. Daño: 🎲 ${dice} [${roll}]. Pierde ${roll} HP.`;

  const saveLine = (base: string, roll: number, target: number, ok: boolean, actEffect: string, failEffect: string) =>
    ok
      ? `**${participant.name}** está ${label(base)}. Save: 🎲 [${roll}] ≥ ${target}. **Éxito** — ${actEffect}.`
      : `**${participant.name}** está ${label(base)}. Save: 🎲 [${roll}] < ${target}. **Fallo** — ${failEffect}.`;

  // -- StatusEffects --
  if (has("BURNED")) {
    const r = roll("BURNED", 4);
    hpDelta -= r;
    hpDamages.push(r);
    messages.push(damageLine("BURNED", r, "1d4"));
  }

  if (has("POISONED")) {
    const r = roll("POISONED", 4);
    hpDelta -= r;
    hpDamages.push(r);
    messages.push(damageLine("POISONED", r, "1d4"));
  }

  if (has("BADLY_POISONED")) {
    const n = getConditionCounter(participant.effects, "BADLY_POISONED");
    const dmg = roll("BADLY_POISONED", 4, n);
    hpDelta -= dmg;
    hpDamages.push(dmg);
    messages.push(damageLine("BADLY_POISONED", dmg, `${n}d4`));
    const s = roll("BADLY_POISONED", 10);
    if (s >= 8) {
      toRemove.push("BADLY_POISONED");
      messages.push(`Save: 🎲 [${s}] ≥ 8. Se ha recuperado de ${label("BADLY_POISONED")}.`);
    } else {
      counterUpdates.push({ base: "BADLY_POISONED", newN: n + 1 });
      messages.push(`Save: 🎲 [${s}] < 8. Sigue con ${label("BADLY_POISONED")} (siguiente turno: ${n + 1}d4).`);
    }
  }

  if (has("FROSTBITE")) {
    const r = roll("FROSTBITE", 4);
    hpDelta -= r;
    hpDamages.push(r);
    messages.push(damageLine("FROSTBITE", r, "1d4"));
  }

  if (has("FROZEN")) {
    const s = roll("FROZEN", 10);
    if (s > 3) {
      messages.push(`**${participant.name}** está ${label("FROZEN")}. Save: 🎲 [${s}] > 3 — puede actuar.`);
    } else {
      canAct = false;
      blockingReason = "congelado";
      messages.push(`🧊 **${participant.name}** está ${label("FROZEN")}. Save: 🎲 [${s}] ≤ 3 — no puede moverse este turno.`);
    }
  }

  if (has("PARALYZED")) {
    const s = roll("PARALYZED", 10);
    if (s >= 4) {
      messages.push(saveLine("PARALYZED", s, 4, true, "puede actuar", ""));
    } else {
      canAct = false;
      blockingReason = "paralizado";
      messages.push(saveLine("PARALYZED", s, 4, false, "", "no puede actuar este turno"));
    }
  }

  if (has("SLEEP")) {
    const s = roll("SLEEP", 10);
    if (s >= 8) {
      toRemove.push("SLEEP");
      messages.push(saveLine("SLEEP", s, 8, true, "despierta y puede actuar", ""));
    } else {
      canAct = false;
      blockingReason = "dormido";
      messages.push(saveLine("SLEEP", s, 8, false, "", "sigue dormido, no puede actuar este turno"));
    }
  }

  if (has("SLEEPY")) {
    const s = roll("SLEEPY", 10);
    if (s >= 6) {
      messages.push(saveLine("SLEEPY", s, 6, true, "resiste el sueño", ""));
    } else {
      toRemove.push("SLEEPY");
      toAdd.push("SLEEP");
      messages.push(`**${participant.name}** está ${label("SLEEPY")}. Save: 🎲 [${s}] < 6. **Fallo** — se ha dormido (${label("SLEEP")}).`);
    }
  }

  // -- ConditionEffects --
  if (has("CURSED")) {
    const dmg = Math.max(1, Math.floor(participant.maxHp / 4));
    hpDelta -= dmg;
    hpDamages.push(dmg);
    messages.push(`⚠️ **${participant.name}** está ${label("CURSED")}. Pierde ${dmg} HP (¼ de HP máx).`);
  }

  if (has("FLINCHED")) {
    canAct = false;
    blockingReason = "amedrentado";
    toRemove.push("FLINCHED");
    messages.push(`**${participant.name}** está ${label("FLINCHED")} — pierde el turno. Se recupera al final del turno.`);
  }

  // -- Weather --
  if (ctx.weather) {
    const w = ctx.weather.value;
    const wLabel = EFFECT_VALUE_LABELS[w] ?? w;
    const immune = WEATHER_IMMUNE_TYPES[w];
    if (immune) {
      const types = ctx.character ? characterTypes(ctx.character) : [];
      const isImmune = types.some((t) => immune.includes(t));
      if (!isImmune) {
        const dmg = Math.max(1, Math.floor(participant.maxHp / WEATHER_DMG_FRACTION));
        hpDelta -= dmg;
        hpDamages.push(dmg);
        messages.push(`⚠️ 🌪️ **${wLabel}**: **${participant.name}** pierde ${dmg} HP (¹⁄₁₆ HP máx).`);
      }
    }
  }

  // -- Terrain (currently: GRASSY_TERRAIN heals 1/16 max HP) --
  if (ctx.terrain) {
    const t = ctx.terrain.value;
    const tLabel = EFFECT_VALUE_LABELS[t] ?? t;
    if (t === "GRASSY_TERRAIN") {
      const heal = Math.max(1, Math.floor(participant.maxHp / 16));
      const capped = Math.min(heal, participant.maxHp - Math.max(0, participant.currentHp + hpDelta));
      if (capped > 0) {
        hpDelta += capped;
        messages.push(`🌿 **${tLabel}**: **${participant.name}** recupera ${capped} HP.`);
      }
    }
    // MISTY_TERRAIN / ELECTRIC_TERRAIN / PSYCHIC_TERRAIN: no turn-start effect.
  }

  return { messages, hpDelta, hpDamages, canAct, toRemove, toAdd, counterUpdates, blockingReason, ccRolls };
}
