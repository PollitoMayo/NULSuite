/**
 * Vacía el dataset del ROL export (los JSONL + MD que llena backfill-channel
 * y la auto-ejecución de `runBackfillIfEmpty`). Borra todo lo que hay bajo
 * ROL_EXPORT_PATH pero mantiene la carpeta raíz, para que el próximo arranque
 * detecte "dataset vacío" y vuelva a backfillear desde cero.
 *
 * Uso:
 *   pnpm --filter @nul/bot dataset:reset          # .env.dev  (ej. ./rol-dev)
 *   pnpm --filter @nul/bot dataset:reset:qa       # .env.qa
 *   pnpm --filter @nul/bot dataset:reset:prod     # .env.prod (/data/rol)
 *
 * Por seguridad el script aborta salvo que pases `--yes` o exportes
 * CONFIRM_RESET=1.
 */
import { promises as fs } from "fs";
import { join, resolve } from "path";
import { ROL_EXPORT_PATH } from "../config.js";

async function listEntries(root: string): Promise<string[]> {
  try {
    return await fs.readdir(root);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
}

async function resetDataset(): Promise<void> {
  const target = resolve(ROL_EXPORT_PATH);
  const confirmed =
    process.argv.includes("--yes") || process.env.CONFIRM_RESET === "1";

  const entries = await listEntries(target);
  if (entries.length === 0) {
    console.log(`[Reset] Dataset ya vacío en ${target}. Nada que hacer.`);
    return;
  }

  if (!confirmed) {
    console.error(
      `[Reset] Abortado: esto borra TODO lo que hay en ${target} ` +
        `(${entries.length} entrada(s) de nivel superior).\n` +
        "        Re-ejecuta con --yes o CONFIRM_RESET=1 si estás segura.",
    );
    process.exit(1);
  }

  console.log(`[Reset] Target: ${target}`);
  console.log(`[Reset] Borrando ${entries.length} entrada(s)…`);

  for (const name of entries) {
    await fs.rm(join(target, name), { recursive: true, force: true });
  }

  console.log("[Reset] Listo. En el próximo arranque, runBackfillIfEmpty volverá a backfillear.");
}

resetDataset().catch((err) => {
  console.error("[Reset] Falló:", err);
  process.exit(1);
});
