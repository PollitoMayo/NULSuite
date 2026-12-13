import { EFFECT_VALUE_LABELS } from "@nul/shared";
import { WEATHER_DMG_FRACTION } from "./constants.js";
import { rollDice } from "./dice.js";
import { hasCondition, getConditionCounter, isConditionToken } from "./participant.js";
import { characterTypes } from "./data.js";
import { WEATHER_IMMUNE_TYPES } from "./field.js";
import { T } from "../texts.js";
import type {
  ConditionCheckResult, EndOfTurnCheckResult, ParticipantParsed, TurnContext,
} from "./types.js";

// -------- Main status rules --------
//
// Six "main" status effects: BURNED, POISONED, PARALYZED, FROZEN, SLEEP, BADLY_POISONED.
//
// Age counter stored as `STATUS:N`:
//   - N = 1: grace turn (just applied — no cure saves, situational-save rolls skipped)
//   - N >= 2: cure saves allowed
// Age increments at end of turn, capped at MAX_STATUS_AGE (3).
// Legacy bare tokens without a counter are treated as age 2 so mid-battle saves work.
//
// Cure saves:
//   - BRN, PAR, PSN: salvation save 1d20 ≥ 15 (cures; for BRN/PSN also skips that turn's damage).
//   - FRZ, SLP: situational save 1d10 ≥ 6 (cures + enables action).
//   - TOX: situational save 1d10 ≥ 6 at start (cures + skips end-of-turn damage).
//
// After any main status ends (cure or expiry), the participant gets a 3-turn
// immunity to ALL main statuses via a STATUS_COOLDOWN token. The current turn
// (the one where the cure happened) counts as turn 1 of the 3.
//
// Minimum damage for any status die is MIN_STATUS_DMG (2). If 1d4 rolls 1, 2 HP is lost.

export const MAIN_STATUS_EFFECTS = [
  "BURNED", "POISONED", "PARALYZED", "FROZEN", "SLEEP", "BADLY_POISONED",
] as const;
export type MainStatus = typeof MAIN_STATUS_EFFECTS[number];

export const STATUS_COOLDOWN_TOKEN  = "STATUS_COOLDOWN";
const STATUS_COOLDOWN_TURNS         = 3;
const MAX_STATUS_AGE                = 3;
const MIN_STATUS_DMG                = 2;
const SALVATION_TARGET              = 15;
const BADLY_POISONED_MAX_N          = 3;

// -------- Volatile status rules --------
//
// Secondary effects that stack on top of main statuses. Max 2 active at once:
// applying a 3rd while 2 are already active fails automatically.
//
// Duration & behavior:
//   - CONFUSED:    on attack attempt, 1d10 ≤ 3 → self-hit 1d4 (lose turn). Lasts 1d6 turns.
//   - INFATUATION: on attack attempt, 1d10 ≤ 3 → lose turn. No duration, no cure.
//   - CURSED:      end-of-turn damage 1d12 until KO. No duration, no cure.
//   - FLINCHED:    lose 1 turn then auto-remove.

export const VOLATILE_EFFECTS = [
  "CONFUSED", "INFATUATION", "CURSED", "FLINCHED",
] as const;
export type VolatileEffect = typeof VOLATILE_EFFECTS[number];

const MAX_VOLATILE_STACK            = 2;
const CONFUSED_SELF_HIT_THRESHOLD   = 3;
const CONFUSED_SELF_HIT_DICE        = 4;  // 1d4 self-damage
const CONFUSED_DURATION_DICE        = 6;  // 1d6 turns
const INFATUATION_BLOCK_THRESHOLD   = 3;
const CURSED_DICE                   = 12; // 1d12 damage per turn

export function isVolatileEffect(base: string): base is VolatileEffect {
  return (VOLATILE_EFFECTS as readonly string[]).includes(base);
}

/** Number of distinct volatile effects currently active on the participant. */
export function countVolatileEffects(effects: string[]): number {
  let n = 0;
  for (const base of VOLATILE_EFFECTS) if (hasCondition(effects, base)) n++;
  return n;
}

/** True if a new volatile effect `base` can be applied (not already present and under the stack cap). */
export function canApplyVolatile(effects: string[], base: string): boolean {
  if (hasCondition(effects, base)) return false;
  return countVolatileEffects(effects) < MAX_VOLATILE_STACK;
}

export function isMainStatus(base: string): base is MainStatus {
  return (MAIN_STATUS_EFFECTS as readonly string[]).includes(base);
}

/** Age of a status token: 0 if absent; the counter if `STATUS:N`; 2 if bare `STATUS` (legacy). */
export function getStatusAge(effects: string[], base: string): number {
  const token = effects.find((t) => isConditionToken(t, base));
  if (!token) return 0;
  const parts = token.split(":");
  if (parts.length < 2) return 2;
  const n = parseInt(parts[1], 10);
  return isNaN(n) ? 2 : n;
}

/** Remaining turns of post-cure immunity to all main statuses. 0 = no cooldown. */
export function statusCooldownRemaining(effects: string[]): number {
  return getConditionCounter(effects, STATUS_COOLDOWN_TOKEN);
}

/** Attaches the initial `:1` age suffix to a main-status token being applied; others pass through. */
export function withInitialAge(valueToken: string): string {
  const base = valueToken.split(":")[0];
  return isMainStatus(base) ? `${base}:1` : valueToken;
}

/** Rolls the initial duration counter for a volatile that has one (CONFUSED → 1d6). */
export function rollVolatileDuration(base: string): number {
  if (base === "CONFUSED") return rollDice(CONFUSED_DURATION_DICE).total;
  return 0;
}

/** Produces the token to persist when applying a volatile effect, including the duration suffix. */
export function volatileTokenWithDuration(base: string, duration: number): string {
  return duration > 0 ? `${base}:${duration}` : base;
}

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
  CONFUSED:       "confuso",
  INFATUATION:    "enamorado",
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
  CONFUSED:       "CNF",
  INFATUATION:    "ATR",
};

// -------- Condition (status effect) checks at turn start --------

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

  const has   = (base: string) => hasCondition(participant.effects, base);
  const age   = (base: string) => getStatusAge(participant.effects, base);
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

  /** Mark a main status as cured and (re)set the global cooldown immediately. */
  const curedMainStatus = (base: string): void => {
    toRemove.push(base);
    counterUpdates.push({ base: STATUS_COOLDOWN_TOKEN, newN: STATUS_COOLDOWN_TURNS });
  };

  const minDmg = (raw: number) => Math.max(MIN_STATUS_DMG, raw);

  const damageLine = (base: string, dmg: number, dice: string, rawRoll: number) =>
    T.battle.conditions.damageLine(participant.name, label(base), dmg, dice, rawRoll);

  const saveLine = (base: string, roll: number, target: number, ok: boolean, actEffect: string, failEffect: string) =>
    ok
      ? T.battle.conditions.situationalSuccess(participant.name, label(base), roll, target, actEffect)
      : T.battle.conditions.situationalFail(participant.name, label(base), roll, target, failEffect);

  const salvationLine = (base: string, roll: number, ok: boolean, actEffect: string, failEffect: string) =>
    ok
      ? T.battle.conditions.salvationSuccess(participant.name, label(base), roll, SALVATION_TARGET, actEffect)
      : T.battle.conditions.salvationFail(participant.name, label(base), roll, SALVATION_TARGET, failEffect);

  // -- BURNED --
  if (has("BURNED")) {
    let cured = false;
    if (age("BURNED") >= 2) {
      const sv = roll("BURNED_SAVE", 20);
      if (sv >= SALVATION_TARGET) {
        curedMainStatus("BURNED");
        messages.push(salvationLine("BURNED", sv, true, T.battle.conditions.cureNoDamage, ""));
        cured = true;
      } else {
        messages.push(salvationLine("BURNED", sv, false, "", T.battle.conditions.stillAffected(label("BURNED"))));
      }
    }
    if (!cured) {
      const raw = roll("BURNED", 4);
      const dmg = minDmg(raw);
      hpDelta -= dmg;
      hpDamages.push(dmg);
      messages.push(damageLine("BURNED", dmg, "1d4", raw));
    }
  }

  // -- POISONED --
  if (has("POISONED")) {
    let cured = false;
    if (age("POISONED") >= 2) {
      const sv = roll("POISONED_SAVE", 20);
      if (sv >= SALVATION_TARGET) {
        curedMainStatus("POISONED");
        messages.push(salvationLine("POISONED", sv, true, T.battle.conditions.cureNoDamage, ""));
        cured = true;
      } else {
        messages.push(salvationLine("POISONED", sv, false, "", T.battle.conditions.stillAffected(label("POISONED"))));
      }
    }
    if (!cured) {
      const raw = roll("POISONED", 4);
      const dmg = minDmg(raw);
      hpDelta -= dmg;
      hpDamages.push(dmg);
      messages.push(damageLine("POISONED", dmg, "1d4", raw));
    }
  }

  // -- BADLY_POISONED: start-of-turn save only; damage lives in end-of-turn hook. --
  if (has("BADLY_POISONED")) {
    if (age("BADLY_POISONED") >= 2) {
      const s = roll("BADLY_POISONED", 10);
      if (s >= 6) {
        curedMainStatus("BADLY_POISONED");
        messages.push(saveLine("BADLY_POISONED", s, 6, true, T.battle.conditions.recoveredFrom(label("BADLY_POISONED")), ""));
      } else {
        messages.push(saveLine("BADLY_POISONED", s, 6, false, "", T.battle.conditions.stillWith(label("BADLY_POISONED"))));
      }
    }
    // Grace turn (age 1): no save; end-of-turn damage applies via runEndOfTurnChecks.
  }

  // -- FROSTBITE (non-main — unchanged mechanics, min-damage applied) --
  if (has("FROSTBITE")) {
    const raw = roll("FROSTBITE", 4);
    const dmg = minDmg(raw);
    hpDelta -= dmg;
    hpDamages.push(dmg);
    messages.push(damageLine("FROSTBITE", dmg, "1d4", raw));
  }

  // -- FROZEN --
  if (has("FROZEN")) {
    if (age("FROZEN") >= 2) {
      const s = roll("FROZEN", 10);
      if (s >= 6) {
        curedMainStatus("FROZEN");
        messages.push(saveLine("FROZEN", s, 6, true, T.battle.conditions.thawAndAct, ""));
      } else {
        canAct = false;
        blockingReason = "congelado";
        messages.push(saveLine("FROZEN", s, 6, false, "", T.battle.conditions.stayFrozen));
      }
    } else {
      canAct = false;
      blockingReason = "congelado";
      messages.push(T.battle.conditions.frozenGraceTurn(participant.name, label("FROZEN")));
    }
  }

  // -- PARALYZED --
  if (has("PARALYZED")) {
    let cured = false;
    if (age("PARALYZED") >= 2) {
      const sv = roll("PARALYZED_SAVE", 20);
      if (sv >= SALVATION_TARGET) {
        curedMainStatus("PARALYZED");
        messages.push(salvationLine("PARALYZED", sv, true, T.battle.conditions.cureCanAct, ""));
        cured = true;
      } else {
        messages.push(salvationLine("PARALYZED", sv, false, "", T.battle.conditions.stillAffected(label("PARALYZED"))));
      }
    }
    if (!cured) {
      const s = roll("PARALYZED", 10);
      if (s >= 4) {
        messages.push(saveLine("PARALYZED", s, 4, true, T.battle.conditions.canAct, ""));
      } else {
        canAct = false;
        blockingReason = "paralizado";
        messages.push(saveLine("PARALYZED", s, 4, false, "", T.battle.conditions.cannotActTurn));
      }
    }
  }

  // -- SLEEP --
  if (has("SLEEP")) {
    if (age("SLEEP") >= 2) {
      const s = roll("SLEEP", 10);
      if (s >= 6) {
        curedMainStatus("SLEEP");
        messages.push(saveLine("SLEEP", s, 6, true, T.battle.conditions.wakeAndAct, ""));
      } else {
        canAct = false;
        blockingReason = "dormido";
        messages.push(saveLine("SLEEP", s, 6, false, "", T.battle.conditions.staySleeping));
      }
    } else {
      canAct = false;
      blockingReason = "dormido";
      messages.push(T.battle.conditions.sleepGraceTurn(participant.name, label("SLEEP")));
    }
  }

  // -- SLEEPY (non-main — transitions to SLEEP with grace turn on fail) --
  if (has("SLEEPY")) {
    const s = roll("SLEEPY", 10);
    if (s >= 6) {
      messages.push(saveLine("SLEEPY", s, 6, true, T.battle.conditions.resistsSleep, ""));
    } else {
      toRemove.push("SLEEPY");
      toAdd.push("SLEEP:1");
      messages.push(T.battle.conditions.sleepyFellAsleep(participant.name, label("SLEEPY"), label("SLEEP"), s));
    }
  }

  // -- CURSED (volatile): 1d12 damage each turn, no cure. --
  if (has("CURSED")) {
    const raw = roll("CURSED", CURSED_DICE);
    const dmg = minDmg(raw);
    hpDelta -= dmg;
    hpDamages.push(dmg);
    messages.push(T.battle.conditions.cursedDamage(participant.name, label("CURSED"), raw, dmg));
  }

  // -- FLINCHED (volatile): skip this turn + auto-remove at end. --
  if (has("FLINCHED")) {
    canAct = false;
    blockingReason = "amedrentado";
    toRemove.push("FLINCHED");
    messages.push(T.battle.conditions.flinchedLose(participant.name, label("FLINCHED")));
  }

  // -- CONFUSED (volatile): checked only when the participant would still act. --
  if (canAct && has("CONFUSED")) {
    const turnsLeft = getConditionCounter(participant.effects, "CONFUSED");
    const s = roll("CONFUSED", 10);
    if (s <= CONFUSED_SELF_HIT_THRESHOLD) {
      const raw = roll("CONFUSED_DMG", CONFUSED_SELF_HIT_DICE);
      const dmg = minDmg(raw);
      hpDelta -= dmg;
      hpDamages.push(dmg);
      canAct = false;
      blockingReason = "confuso";
      messages.push(T.battle.conditions.confusedSelfHit(participant.name, s, raw, dmg, turnsLeft));
    } else {
      messages.push(T.battle.conditions.confusedResists(participant.name, s, turnsLeft));
    }
  }

  // -- INFATUATION (volatile): checked only when the participant would still act. --
  if (canAct && has("INFATUATION")) {
    const s = roll("INFATUATION", 10);
    if (s <= INFATUATION_BLOCK_THRESHOLD) {
      canAct = false;
      blockingReason = "enamorado";
      messages.push(T.battle.conditions.infatuationBlock(participant.name, s));
    } else {
      messages.push(T.battle.conditions.infatuationResists(participant.name, s));
    }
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
        messages.push(T.battle.field.weatherDamage(participant.name, wLabel, dmg));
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
        messages.push(T.battle.field.terrainHeal(participant.name, tLabel, capped));
      }
    }
    // MISTY_TERRAIN / ELECTRIC_TERRAIN / PSYCHIC_TERRAIN: no turn-start effect.
  }

  return { messages, hpDelta, hpDamages, canAct, toRemove, toAdd, counterUpdates, blockingReason, ccRolls };
}

// -------- End-of-turn checks --------
// Runs AFTER the attacker's action resolves. Responsibilities:
//   1. BADLY_POISONED damage (unless cured at start of turn)
//   2. Age increment for every still-active main status (cap MAX_STATUS_AGE)
//   3. STATUS_COOLDOWN countdown (removed when it reaches 0)

export function runEndOfTurnChecks(
  participant: ParticipantParsed,
  justCured:   string[] = [],
  prerolled?:  Record<string, number[]>,
): EndOfTurnCheckResult {
  const messages: string[] = [];
  const hpDamages: number[] = [];
  const counterUpdates: { base: string; newN: number }[] = [];
  const toRemove: string[] = [];
  const eotRolls: Record<string, number[]> = {};
  let hpDelta = 0;

  const has   = (base: string) => hasCondition(participant.effects, base);
  const label = (base: string) => CONDITION_LABELS[base] ?? base.toLowerCase();

  const roll = (condition: string, faces: number, count = 1): number => {
    const idx      = eotRolls[condition]?.length ?? 0;
    const existing = prerolled?.[condition];
    const value    = existing && idx < existing.length
      ? existing[idx]
      : rollDice(faces, count).total;
    (eotRolls[condition] ??= []).push(value);
    return value;
  };

  // 1. BADLY_POISONED end-of-turn damage.
  if (has("BADLY_POISONED") && !justCured.includes("BADLY_POISONED")) {
    const rawN = getConditionCounter(participant.effects, "BADLY_POISONED");
    const n    = Math.min(BADLY_POISONED_MAX_N, rawN);
    const raw  = roll("BADLY_POISONED_DMG", 4, n);
    const dmg  = Math.max(MIN_STATUS_DMG, raw);
    hpDelta -= dmg;
    hpDamages.push(dmg);
    messages.push(T.battle.conditions.toxEotDamage(participant.name, label("BADLY_POISONED"), n, raw, dmg));
  }

  // 2. Age increment for every still-active main status.
  for (const base of MAIN_STATUS_EFFECTS) {
    if (!has(base) || justCured.includes(base)) continue;
    const n    = getConditionCounter(participant.effects, base);
    const next = Math.min(MAX_STATUS_AGE, n + 1);
    if (next !== n) counterUpdates.push({ base, newN: next });
  }

  // 3. CONFUSED duration countdown. 1d6 turns on application, −1 each end-of-turn.
  if (has("CONFUSED")) {
    const n    = getConditionCounter(participant.effects, "CONFUSED");
    const next = n - 1;
    if (next <= 0) {
      toRemove.push("CONFUSED");
      messages.push(T.battle.conditions.confusedExpires(participant.name));
    } else {
      counterUpdates.push({ base: "CONFUSED", newN: next });
    }
  }

  // 4. Cooldown countdown. If a main status was cured this turn, cc already set
  //    COOLDOWN=STATUS_COOLDOWN_TURNS; we tick that down by 1 so the cure turn
  //    itself counts as turn 1 of the 3-turn immunity.
  const justCuredMain = MAIN_STATUS_EFFECTS.some((s) => justCured.includes(s));
  if (justCuredMain) {
    counterUpdates.push({ base: STATUS_COOLDOWN_TOKEN, newN: STATUS_COOLDOWN_TURNS - 1 });
  } else if (has(STATUS_COOLDOWN_TOKEN)) {
    const n    = getConditionCounter(participant.effects, STATUS_COOLDOWN_TOKEN);
    const next = n - 1;
    if (next <= 0) toRemove.push(STATUS_COOLDOWN_TOKEN);
    else counterUpdates.push({ base: STATUS_COOLDOWN_TOKEN, newN: next });
  }

  return { messages, hpDelta, hpDamages, counterUpdates, toRemove, eotRolls };
}
