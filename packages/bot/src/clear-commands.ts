import { REST, Routes } from "discord.js";

/**
 * Purge all registered application commands.
 *
 * Usage:
 *   pnpm --filter @nul/bot clear:commands --guild    # clears the dev guild only (uses GUILD_ID)
 *   pnpm --filter @nul/bot clear:commands --global   # clears global commands (prod scope)
 *   pnpm --filter @nul/bot clear:commands --all      # clears both
 *
 * Needed when we remove commands from the code: Discord keeps whatever was
 * registered until we PUT a new (possibly empty) body over it. The regular
 * deploy-commands script only touches one scope at a time.
 */

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;
const guildId = process.env.GUILD_ID;

if (!token || !clientId) {
  throw new Error("DISCORD_TOKEN and CLIENT_ID must be set.");
}

const args = new Set(process.argv.slice(2));
const wantGuild  = args.has("--guild")  || args.has("--all");
const wantGlobal = args.has("--global") || args.has("--all");

if (!wantGuild && !wantGlobal) {
  console.error("Usage: tsx clear-commands.ts [--guild] [--global] [--all]");
  process.exit(1);
}

(async () => {
  const rest = new REST().setToken(token);

  if (wantGuild) {
    if (!guildId) {
      console.warn("[Clear] Skipping guild clear: GUILD_ID is not set.");
    } else {
      await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: [] });
      console.log(`[Clear] Cleared all guild commands in ${guildId}.`);
    }
  }

  if (wantGlobal) {
    await rest.put(Routes.applicationCommands(clientId), { body: [] });
    console.log(`[Clear] Cleared all global commands. (Discord client cache may take up to 1h to refresh.)`);
  }
})();
