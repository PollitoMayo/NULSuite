import { Stat, type ArchetypeData } from "@nul/shared";
import { STAT_TOKEN_RE } from "./constants.js";
import { hasCondition } from "./participant.js";

export const STAT_BY_LABEL: Record<string, Stat> = {
  ATK:      Stat.ATK,
  DEF:      Stat.DEF,
  "SP.ATK": Stat.SP_ATK,
  SP_ATK:   Stat.SP_ATK,
  "SP.DEF": Stat.SP_DEF,
  SP_DEF:   Stat.SP_DEF,
  SPD:      Stat.SPD,
  ACC:      Stat.ACC,
};

export function statFromLabel(raw: string | undefined): Stat | null {
  if (!raw) return null;
  const key = raw.trim().toUpperCase();
  return STAT_BY_LABEL[key] ?? null;
}

/**
 * Resolves a move category to (attackStat, defenseStat) or null for non-damaging.
 * Per game rule: `physical` → ATK vs DEF, `status` → SP.ATK vs SP.DEF,
 * `other` (or anything else) → no damage roll (side effects still apply).
 */
export function categoryDamageStats(cat: string | undefined): { atk: Stat; def: Stat } | null {
  switch ((cat ?? "").toLowerCase()) {
    case "physical": return { atk: Stat.ATK,    def: Stat.DEF };
    case "status":
    case "special":  return { atk: Stat.SP_ATK, def: Stat.SP_DEF };
    case "other":
    default:         return null;
  }
}

export function statBaseFromArchetype(arch: ArchetypeData | undefined, stat: Stat): number {
  if (!arch) return 0;
  const raw = ({
    [Stat.ATK]:    arch.atk,
    [Stat.DEF]:    arch.def,
    [Stat.SP_ATK]: arch.spAtk,
    [Stat.SP_DEF]: arch.spDef,
    [Stat.SPD]:    arch.spd,
    [Stat.ACC]:    arch.acc,
  } as Record<Stat, string>)[stat];
  const n = parseInt(raw ?? "0", 10);
  return isNaN(n) ? 0 : n;
}

/**
 * Sum of stat-stage tokens (ATK+1, SPD-2, ...) plus status penalties:
 * BRN → ATK -2, PAR → SPD -2, FRB → SP.ATK -2.
 */
export function statDeltaFromEffects(effects: string[], stat: Stat): number {
  let delta = 0;
  const target = stat.toUpperCase();
  for (const e of effects) {
    const m = e.match(STAT_TOKEN_RE);
    if (!m) continue;
    if (m[1] !== target) continue;
    const n = parseInt(m[2], 10);
    if (!isNaN(n)) delta += n;
  }
  if (stat === Stat.ATK    && hasCondition(effects, "BURNED"))    delta -= 2;
  if (stat === Stat.SPD    && hasCondition(effects, "PARALYZED")) delta -= 2;
  if (stat === Stat.SP_ATK && hasCondition(effects, "FROSTBITE")) delta -= 2;
  return delta;
}

export function effectiveStat(arch: ArchetypeData | undefined, effects: string[], stat: Stat): number {
  return statBaseFromArchetype(arch, stat) + statDeltaFromEffects(effects, stat);
}
