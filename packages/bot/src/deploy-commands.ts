import { readdirSync } from "fs";
import { join } from "path";
import { REST, Routes, SlashCommandBuilder } from "discord.js";
import { isCommandGroup, type Command, type CommandGroup } from "./types/Command.js";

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

  let totalSubcommands = 0;
  for (const file of commandFiles) {
    const mod = await import(join(commandsPath, file));
    const entry = (mod.command ?? mod.commandGroup) as Command | CommandGroup | undefined;
    if (!entry?.data) continue;

    if (isCommandGroup(entry)) {
      nulCommand.addSubcommandGroup(entry.data);
      const names = Object.keys(entry.subcommands);
      totalSubcommands += names.length;
      console.log(`[Deploy] Added group: /nul ${entry.data.name} (${names.join(", ")})`);
    } else {
      nulCommand.addSubcommand(entry.data);
      totalSubcommands += 1;
      console.log(`[Deploy] Added subcommand: /nul ${entry.data.name}`);
    }
  }

  const rest = new REST().setToken(token);

  if (isDev && guildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), {
      body: [nulCommand.toJSON()],
    });
    console.log(`[Deploy] Registered /nul with ${totalSubcommands} subcommand(s) (DEV) in guild ${guildId}`);
  } else {
    await rest.put(Routes.applicationCommands(clientId), {
      body: [nulCommand.toJSON()],
    });
    console.log(`[Deploy] Registered /nul with ${totalSubcommands} subcommand(s) (PROD)`);
  }
})();
