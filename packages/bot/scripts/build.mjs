#!/usr/bin/env node
/**
 * Build wrapper that respects BATALLAS_HABILITADAS.
 *
 * - BATALLAS_HABILITADAS=TRUE → all source files are compiled.
 * - anything else            → battle feature files are excluded from tsc
 *                              and the `batalla` / `battle-end` command
 *                              files never reach the output bundle.
 *
 * The runtime dispatcher (src/events/interactionCreate.ts) already short-
 * circuits battle handlers when the flag is off, so excluding the files
 * from compilation does not break the rest of the bot.
 */
import { spawnSync } from "node:child_process";
import { cpSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(__dirname, "..");

const battlesEnabled = process.env.BATALLAS_HABILITADAS === "TRUE";

const BATTLE_PATHS = [
  "src/battle/**",
  "src/commands/batalla.ts",
  "src/commands/battle-end.ts",
  "src/db/battles.ts",
];

const baseConfig = JSON.parse(
  readFileSync(resolve(pkgRoot, "tsconfig.json"), "utf8"),
);

const buildConfig = {
  ...baseConfig,
  exclude: battlesEnabled ? [] : BATTLE_PATHS,
};

const buildConfigPath = resolve(pkgRoot, "tsconfig.build.json");
writeFileSync(buildConfigPath, JSON.stringify(buildConfig, null, 2) + "\n");

console.log(`[Build] BATALLAS_HABILITADAS=${battlesEnabled ? "TRUE" : "FALSE"} → battle files ${battlesEnabled ? "INCLUDED" : "EXCLUDED"}`);

const tsc = spawnSync(
  "npx",
  ["tsc", "-p", "tsconfig.build.json"],
  { stdio: "inherit", cwd: pkgRoot, shell: true },
);

if (tsc.status !== 0) {
  process.exit(tsc.status ?? 1);
}

const migrationsSrc = resolve(pkgRoot, "src/db/migrations");
const migrationsDst = resolve(pkgRoot, "dist/db/migrations");
mkdirSync(dirname(migrationsDst), { recursive: true });
cpSync(migrationsSrc, migrationsDst, { recursive: true });

console.log("[Build] Done.");
