// -------- Type effectiveness (standard Pokémon chart) --------
// Multipliers combine multiplicatively per defender type:
//   immune    (×0)    → attack does no damage
//   quarter   (×0.25) → -6   (both defender types resist)
//   half      (×0.5)  → -4
//   neutral   (×1)    →  0
//   double    (×2)    → +4
//   quadruple (×4)    → +6   (both defender types weak)

const SE_TABLE: Record<string, string[]> = {
  normal:   [],
  fire:     ["grass", "ice", "bug", "steel"],
  water:    ["fire", "ground", "rock"],
  electric: ["water", "flying"],
  grass:    ["water", "ground", "rock"],
  ice:      ["grass", "ground", "flying", "dragon"],
  fighting: ["normal", "ice", "rock", "dark", "steel"],
  poison:   ["grass", "fairy"],
  ground:   ["fire", "electric", "poison", "rock", "steel"],
  flying:   ["grass", "fighting", "bug"],
  psychic:  ["fighting", "poison"],
  bug:      ["grass", "psychic", "dark"],
  rock:     ["fire", "ice", "flying", "bug"],
  ghost:    ["psychic", "ghost"],
  dragon:   ["dragon"],
  dark:     ["psychic", "ghost"],
  steel:    ["ice", "rock", "fairy"],
  fairy:    ["fighting", "dragon", "dark"],
};

const NVE_TABLE: Record<string, string[]> = {
  normal:   ["rock", "steel"],
  fire:     ["fire", "water", "rock", "dragon"],
  water:    ["water", "grass", "dragon"],
  electric: ["electric", "grass", "dragon"],
  grass:    ["fire", "grass", "poison", "flying", "bug", "dragon", "steel"],
  ice:      ["fire", "water", "ice", "steel"],
  fighting: ["poison", "flying", "psychic", "bug", "fairy"],
  poison:   ["poison", "ground", "rock", "ghost"],
  ground:   ["grass", "bug"],
  flying:   ["electric", "rock", "steel"],
  psychic:  ["psychic", "steel"],
  bug:      ["fire", "fighting", "poison", "flying", "ghost", "steel", "fairy"],
  rock:     ["fighting", "ground", "steel"],
  ghost:    ["dark"],
  dragon:   ["steel"],
  dark:     ["fighting", "dark", "fairy"],
  steel:    ["fire", "water", "electric", "steel"],
  fairy:    ["fire", "poison", "steel"],
};

const IMM_TABLE: Record<string, string[]> = {
  normal:   ["ghost"],
  electric: ["ground"],
  fighting: ["ghost"],
  poison:   ["steel"],
  ground:   ["flying"],
  psychic:  ["dark"],
  ghost:    ["normal"],
  dragon:   ["fairy"],
};

export type EffectivenessLabel =
  | "inmune"
  | "no efectivo"
  | "poco eficaz"
  | "neutral"
  | "muy eficaz"
  | "super eficaz";

export type EffectivenessResult = {
  multiplier: number;              // 0, 0.25, 0.5, 1, 2, 4
  delta:      number;              // damage adjustment; 0 when immune
  immune:     boolean;
  label:      EffectivenessLabel;
};

/**
 * Computes the attacking move's effectiveness against the defender's full type
 * set by chaining per-type multipliers (×0 / ×0.5 / ×1 / ×2), then mapping the
 * final multiplier to the integer damage adjustment used by this system.
 */
export function typeEffectiveness(
  attackerType:  string,
  defenderTypes: string[],
): EffectivenessResult {
  const atk = attackerType?.toLowerCase();
  if (!atk) return { multiplier: 1, delta: 0, immune: false, label: "neutral" };

  let mult = 1;
  for (const raw of defenderTypes) {
    const d = raw?.toLowerCase();
    if (!d) continue;
    if      (IMM_TABLE[atk]?.includes(d)) mult *= 0;
    else if (SE_TABLE[atk]?.includes(d))  mult *= 2;
    else if (NVE_TABLE[atk]?.includes(d)) mult *= 0.5;
  }

  if (mult === 0)    return { multiplier: 0,    delta:  0, immune: true,  label: "inmune" };
  if (mult === 0.25) return { multiplier: 0.25, delta: -6, immune: false, label: "no efectivo" };
  if (mult === 0.5)  return { multiplier: 0.5,  delta: -4, immune: false, label: "poco eficaz" };
  if (mult === 2)    return { multiplier: 2,    delta:  4, immune: false, label: "muy eficaz" };
  if (mult === 4)    return { multiplier: 4,    delta:  6, immune: false, label: "super eficaz" };
  return { multiplier: 1, delta: 0, immune: false, label: "neutral" };
}
