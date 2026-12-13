import { readdirSync } from "fs";
import { join } from "path";
import { REST, Routes, SlashCommandBuilder } from "discord.js";
import {
  isCommandGroup,
  isContextMenuCommand,
  type CommandModule,
} from "./types/Command.js";
import { BATTLES_ENABLED, BATTLE_COMMAND_FILES } from "./config.js";

const token = process.env.DISCORD_TOKEN!;
const clientId = process.env.CLIENT_ID!;
const guildId = process.env.GUILD_ID;
const isDev = process.env.NODE_ENV === "development";

if (!token || !clientId) {
  throw new Error("DISCORD_TOKEN and CLIENT_ID must be set.");
}

(async () => {
  const nulCommand = new SlashCommandBuilder()
    .setName("nul")
    .setDescription("NUL Bot commands");

  const commandsPath = join(__dirname, "commands");
  const ext = __filename.endsWith(".ts") ? ".ts" : ".js";
  const commandFiles = readdirSync(commandsPath).filter((f) => f.endsWith(ext));

  const contextMenuDefs: object[] = [];
  let totalSubcommands = 0;

  for (const file of commandFiles) {
    if (!BATTLES_ENABLED && BATTLE_COMMAND_FILES.has(file)) {
      console.log(`[Deploy] Skipping ${file}: BATALLAS_HABILITADAS is off`);
      continue;
    }
    const mod = await import(join(commandsPath, file));
    const entry = (mod.command ?? mod.commandGroup ?? mod.contextMenuCommand) as CommandModule | undefined;
    if (!entry?.data) continue;

    if (isCommandGroup(entry)) {
      nulCommand.addSubcommandGroup(entry.data);
      const names = Object.keys(entry.subcommands);
      totalSubcommands += names.length;
      console.log(`[Deploy] Added group: /nul ${entry.data.name} (${names.join(", ")})`);
    } else if (isContextMenuCommand(entry)) {
      contextMenuDefs.push(entry.data.toJSON());
      console.log(`[Deploy] Added context menu command: ${entry.data.name}`);
    } else {
      nulCommand.addSubcommand(entry.data);
      totalSubcommands += 1;
      console.log(`[Deploy] Added subcommand: /nul ${entry.data.name}`);
    }
  }

  const body = [nulCommand.toJSON(), ...contextMenuDefs];
  const rest = new REST().setToken(token);

  if (isDev && guildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });
    console.log(`[Deploy] Registered /nul (${totalSubcommands} subcommand(s)) + ${contextMenuDefs.length} context menu command(s) (DEV) in guild ${guildId}`);
  } else {
    await rest.put(Routes.applicationCommands(clientId), { body });
    console.log(`[Deploy] Registered /nul (${totalSubcommands} subcommand(s)) + ${contextMenuDefs.length} context menu command(s) (PROD)`);
  }
})();
