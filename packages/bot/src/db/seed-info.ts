import { eq } from "drizzle-orm";
import { DEFAULT_INFO_TEXTS, infoTexts } from "@nul/shared";
import { db, pool } from "./client.js";

/**
 * Seeds the /info pool for the configured GUILD_ID with the DEFAULT_INFO_TEXTS
 * shipped in @nul/shared. Idempotent: if the guild's pool already has any
 * rows, this is a no-op so re-running won't duplicate the defaults.
 *
 * Usage:
 *   pnpm --filter @nul/bot db:seed:info        # dev guild (.env.dev)
 *   pnpm --filter @nul/bot db:seed:info:prod   # prod guild (.env.prod)
 */
async function seedInfo(): Promise<void> {
  const guildId = process.env.GUILD_ID;
  if (!guildId) {
    throw new Error("GUILD_ID must be set to seed the /info pool.");
  }

  const existing = await db
    .select({ id: infoTexts.id })
    .from(infoTexts)
    .where(eq(infoTexts.guildId, guildId))
    .limit(1);

  if (existing.length) {
    console.log(`[Seed] Guild ${guildId} already has /info texts — skipping.`);
    return;
  }

  const rows = await db
    .insert(infoTexts)
    .values(DEFAULT_INFO_TEXTS.map((text) => ({ guildId, text })))
    .returning({ id: infoTexts.id });

  console.log(`[Seed] Inserted ${rows.length} default /info text(s) for guild ${guildId}.`);
}

seedInfo()
  .then(() => pool.end())
  .catch((err) => {
    console.error("[Seed] Failed:", err);
    process.exit(1);
  });
