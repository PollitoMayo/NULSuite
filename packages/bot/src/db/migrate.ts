import { readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "./client.js";

type JournalEntry = { idx: number; version: string; when: number; tag: string; breakpoints: boolean };
type Journal      = { version: string; dialect: string; entries: JournalEntry[] };

/** Normalizes `when` timestamps in `_journal.json` so they are strictly
 *  increasing by `idx`. Drizzle's migrator applies migrations in `when` order
 *  and skips any whose `when` is ≤ the max already-applied timestamp — so a
 *  new migration generated while the system clock was skewed can be silently
 *  ignored. We fix that up on every boot: safe (never alters SQL content),
 *  idempotent (noop when already ordered), and doesn't interrupt startup. */
function normalizeJournal(migrationsFolder: string): void {
  const journalPath = join(migrationsFolder, "meta", "_journal.json");
  let raw: string;
  try {
    raw = readFileSync(journalPath, "utf-8");
  } catch (err) {
    console.warn("[DB] Could not read migrations journal:", err);
    return;
  }

  let journal: Journal;
  try {
    journal = JSON.parse(raw) as Journal;
  } catch (err) {
    console.warn("[DB] Migrations journal is not valid JSON:", err);
    return;
  }

  const sorted = [...journal.entries].sort((a, b) => a.idx - b.idx);
  let changed = false;
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (curr.when <= prev.when) {
      const fixed = prev.when + 1;
      console.warn(
        `[DB] Journal out of order: ${curr.tag} (idx ${curr.idx}) had when=${curr.when} ≤ ${prev.tag} (${prev.when}); bumping to ${fixed}.`,
      );
      curr.when = fixed;
      changed = true;
    }
  }

  if (!changed) return;

  journal.entries = sorted;
  try {
    writeFileSync(journalPath, JSON.stringify(journal, null, 2) + "\n", "utf-8");
    console.warn("[DB] Rewrote migrations journal with normalized timestamps.");
  } catch (err) {
    // Read-only FS (container layer) — we still corrected the in-memory copy
    // but drizzle re-reads from disk, so warn loudly instead of silently
    // continuing. Operator can rebuild the image with the committed fix.
    console.error("[DB] Journal needs rewrite but filesystem is read-only:", err);
  }
}

export async function runMigrations(): Promise<void> {
  const migrationsFolder = join(__dirname, "migrations");
  normalizeJournal(migrationsFolder);
  await migrate(db, { migrationsFolder });
}

if (require.main === module) {
  runMigrations()
    .then(() => {
      console.log("[DB] Migrations complete.");
      return pool.end();
    })
    .catch((err) => {
      console.error("[DB] Migration failed:", err);
      process.exit(1);
    });
}
