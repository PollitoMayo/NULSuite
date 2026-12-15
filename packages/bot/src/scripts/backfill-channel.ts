/**
 * Ad-hoc backfill for a single Discord channel. Intended to be run from
 * Portainer's container console when you want to snapshot a channel's
 * history without touching the live-listener whitelist (ROL_CHANNEL_IDS).
 *
 * Usage (inside the bot container):
 *   node packages/bot/dist/scripts/backfill-channel.js <channelId>
 *
 * Or via npm script:
 *   pnpm --filter @nul/bot backfill:channel <channelId>
 *
 * IMPORTANT: this script opens its own Discord gateway session with the
 * same DISCORD_TOKEN as the running bot. If the main bot container is up
 * at the same time, Discord will drop one of the two sessions. Stop the
 * bot service in Portainer first, run this script, then start it again.
 *
 * NOTE: the backfilled channel does NOT need to be in ROL_CHANNEL_IDS.
 * The script backfills any channel the bot can see. If the channel isn't
 * in the whitelist, the live listener won't capture NEW messages after
 * this snapshot — only the historical snapshot gets written.
 */

import { Client, Events, GatewayIntentBits } from "discord.js";
import { backfillOneChannel } from "../services/rolBackfill.js";

async function main() {
  const channelId = process.argv[2]?.trim();
  if (!channelId) {
    console.error(
      "Usage: node backfill-channel.js <channelId>\n" +
        "Example: node backfill-channel.js 1234567890123456789",
    );
    process.exit(1);
  }

  const token = process.env.DISCORD_TOKEN;
  if (!token) {
    console.error("[Backfill] DISCORD_TOKEN is not set.");
    process.exit(1);
  }

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.GuildMembers,
    ],
  });

  client.once(Events.ClientReady, async (c) => {
    console.log(`[Backfill] Logged in as ${c.user.tag}`);

    let ran = false;
    for (const guild of c.guilds.cache.values()) {
      const channel = guild.channels.cache.get(channelId);
      if (!channel) continue;
      ran = true;
      try {
        const stats = await backfillOneChannel(guild, channelId);
        const secs = (stats.elapsedMs / 1000).toFixed(1);
        console.log(
          `[Backfill] Done: "${stats.channelName}" — ` +
            `${stats.threads} hilo(s), ${secs}s`,
        );
      } catch (err) {
        console.error(
          `[Backfill] Failed in guild ${guild.name}:`,
          (err as Error).message,
        );
        process.exitCode = 1;
      }
    }

    if (!ran) {
      console.error(
        `[Backfill] Channel ${channelId} not found in any guild the bot is in.`,
      );
      process.exitCode = 1;
    }

    await client.destroy();
  });

  await client.login(token);
}

main().catch((err) => {
  console.error("[Backfill] Fatal:", err);
  process.exit(1);
});
