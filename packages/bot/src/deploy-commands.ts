import { readdirSync } from "fs";
import { join } from "path";
import { REST, Routes } from "discord.js";
import {
  isContextMenuCommand,
  isTopLevelCommand,
  type CommandModule,
} from "./types/Command.js";
import {
  BATTLES_ENABLED,
  BATTLE_COMMAND_FILES,
  ECONOMY_ENABLED,
  ECONOMY_COMMAND_FILES,
  LEGACY_COMMANDS_ENABLED,
  LEGACY_COMMAND_FILES,
} from "./config.js";

const token = process.env.DISCORD_TOKEN!;
const clientId = process.env.CLIENT_ID!;
const guildId = process.env.GUILD_ID;
const isDev = process.env.NODE_ENV === "development";

if (!token || !clientId) {
  throw new Error("DISCORD_TOKEN and CLIENT_ID must be set.");
}

(async () => {
  const commandsPath = join(__dirname, "commands");
  const ext = __filename.endsWith(".ts") ? ".ts" : ".js";
  const commandFiles = readdirSync(commandsPath).filter((f) => f.endsWith(ext));

  const contextMenuDefs: object[] = [];
  const topLevelDefs:    object[] = [];

  for (const file of commandFiles) {
    if (!BATTLES_ENABLED && BATTLE_COMMAND_FILES.has(file)) {
      console.log(`[Deploy] Skipping ${file}: BATALLAS_HABILITADAS is off`);
      continue;
    }
    if (!LEGACY_COMMANDS_ENABLED && LEGACY_COMMAND_FILES.has(file)) {
      console.log(`[Deploy] Skipping ${file}: COMANDOS_LEGACY_HABILITADOS is off`);
      continue;
    }
    if (!ECONOMY_ENABLED && ECONOMY_COMMAND_FILES.has(file)) {
      console.log(`[Deploy] Skipping ${file}: ECONOMY_ENABLED is off`);
      continue;
    }
    const mod = await import(join(commandsPath, file));
    const entries = [mod.contextMenuCommand, mod.topLevelCommand]
      .filter((e): e is CommandModule => !!e?.data);
    if (!entries.length) continue;

    for (const entry of entries) {
      if (isContextMenuCommand(entry)) {
        contextMenuDefs.push(entry.data.toJSON());
        console.log(`[Deploy] Added context menu command: ${entry.data.name}`);
      } else if (isTopLevelCommand(entry)) {
        topLevelDefs.push(entry.data.toJSON());
        console.log(`[Deploy] Added top-level command: /${entry.data.name}`);
      }
    }
  }

  const body = [...contextMenuDefs, ...topLevelDefs];
  const rest = new REST().setToken(token);

  if (isDev && guildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });
    console.log(`[Deploy] Registered ${contextMenuDefs.length} context menu + ${topLevelDefs.length} top-level command(s) (DEV) in guild ${guildId}`);
  } else {
    await rest.put(Routes.applicationCommands(clientId), { body });
    console.log(`[Deploy] Registered ${contextMenuDefs.length} context menu + ${topLevelDefs.length} top-level command(s) (PROD)`);
  }
})();
