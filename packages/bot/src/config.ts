export const BATTLES_ENABLED = process.env.BATALLAS_HABILITADAS === "TRUE";

export const BATTLE_COMMAND_FILES = new Set([
  "batalla.ts",
  "batalla.js",
  "battle-end.ts",
  "battle-end.js",
]);

/** All legacy slash commands (economy, battle, etc.). Hidden from Discord by
 *  default; set COMANDOS_LEGACY_HABILITADOS=TRUE to keep deploying them (useful
 *  for local dev while the production rollout is just /info). */
export const LEGACY_COMMANDS_ENABLED =
  process.env.COMANDOS_LEGACY_HABILITADOS === "TRUE";

export const LEGACY_COMMAND_FILES = new Set([
  "balance.ts",      "balance.js",
  "batalla.ts",      "batalla.js",
  "battle-end.ts",   "battle-end.js",
  "comprar.ts",      "comprar.js",
  "crime.ts",        "crime.js",
  "leaderboard.ts",  "leaderboard.js",
  "tienda.ts",       "tienda.js",
  "usar.ts",         "usar.js",
  "work.ts",         "work.js",
]);
