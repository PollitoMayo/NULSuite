import { eq } from "drizzle-orm";
import { DEFAULT_INFO_TEXTS, infoTexts } from "@nul/shared";
import { db } from "../db/client.js";

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Picks a random /info message for the given guild. Falls back to the
 *  shared default pool when the guild has no custom texts configured — the
 *  seeder (`pnpm db:seed:info`) is what normally plants the defaults in DB. */
export async function pickInfoText(guildId: string | null): Promise<string> {
  if (guildId) {
    const rows = await db
      .select({ text: infoTexts.text })
      .from(infoTexts)
      .where(eq(infoTexts.guildId, guildId));
    if (rows.length) return pick(rows).text;
  }
  return pick(DEFAULT_INFO_TEXTS);
}
