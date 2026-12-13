export const BATTLES_ENABLED = process.env.BATALLAS_HABILITADAS === "TRUE";

export const BATTLE_COMMAND_FILES = new Set([
  "batalla.ts",
  "batalla.js",
  "battle-end.ts",
  "battle-end.js",
]);
