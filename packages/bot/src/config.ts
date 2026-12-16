export const BATTLES_ENABLED = process.env.BATALLAS_HABILITADAS === "TRUE";

/** Base path where the ROL export writes its JSONL files. Inside the prod
 *  container this maps to the `nul-rol` Docker volume mount; override via
 *  env for local dev (e.g. `ROL_EXPORT_PATH=./rol-dev`). */
export const ROL_EXPORT_PATH = process.env.ROL_EXPORT_PATH?.trim() || "/data/rol";

/** Discord channel IDs (CSV) that get exported. Channels outside this list
 *  — and their threads — are ignored by both backfill and live listeners. */
export const ROL_CHANNEL_IDS = new Set(
  (process.env.ROL_CHANNEL_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean),
);

export const ROL_EXPORT_ENABLED = ROL_CHANNEL_IDS.size > 0;

/** IANA timezone for the human-readable timestamps written to Markdown.
 *  Defaults to Chile; override with `ROL_EXPORT_TZ=America/New_York` etc. */
export const ROL_EXPORT_TZ =
  process.env.ROL_EXPORT_TZ?.trim() || "America/Santiago";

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
  "batalla.ts",      "batalla.js",
  "battle-end.ts",   "battle-end.js",
]);

/** Gates the deployment and loading of all economy slash commands
 *  (billetera, chambear, comprar, crimen, inventario, ranking,
 *  recompensa, tienda, usar). Set ECONOMY_ENABLED=TRUE to enable. */
export const ECONOMY_ENABLED = process.env.ECONOMY_ENABLED === "TRUE";

export const ECONOMY_COMMAND_FILES = new Set([
  "billetera.ts",  "billetera.js",
  "chambear.ts",   "chambear.js",
  "comprar.ts",    "comprar.js",
  "crimen.ts",     "crimen.js",
  "inventario.ts", "inventario.js",
  "ranking.ts",    "ranking.js",
  "recompensa.ts", "recompensa.js",
  "tienda.ts",     "tienda.js",
  "usar.ts",       "usar.js",
]);

/** Discord IDs (CSV) authorized to execute moderator-only commands like
 *  /recompensa. Empty set means no one is allowed. */
export const BOT_ADMIN_IDS = new Set(
  (process.env.BOT_ADMIN_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean),
);

export function isBotAdmin(discordId: string): boolean {
  return BOT_ADMIN_IDS.has(discordId);
}
