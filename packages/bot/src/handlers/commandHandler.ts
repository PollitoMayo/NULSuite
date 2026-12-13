import { readdirSync } from "fs";
import { join } from "path";
import { ExtendedClient } from "../types/ExtendedClient.js";
import {
  isCommandGroup,
  isContextMenuCommand,
  type Command,
  type CommandGroup,
  type CommandModule,
  type ContextMenuCommand,
} from "../types/Command.js";
import { BATTLES_ENABLED, BATTLE_COMMAND_FILES } from "../config.js";

export async function loadCommands(client: ExtendedClient): Promise<void> {
  const commandsPath = join(__dirname, "..", "commands");
  const ext = __filename.endsWith(".ts") ? ".ts" : ".js";
  const commandFiles = readdirSync(commandsPath).filter((f) => f.endsWith(ext));

  for (const file of commandFiles) {
    if (!BATTLES_ENABLED && BATTLE_COMMAND_FILES.has(file)) {
      console.log(`[Commands] Skipping ${file}: BATALLAS_HABILITADAS is off`);
      continue;
    }
    const filePath = join(commandsPath, file);
    const mod = await import(filePath);
    const entry = (mod.command ?? mod.commandGroup ?? mod.contextMenuCommand) as CommandModule | undefined;
    if (!entry?.data) {
      console.warn(`[Commands] Skipping ${file}: missing command/commandGroup/contextMenuCommand export`);
      continue;
    }
    if (isCommandGroup(entry)) {
      for (const [subName, sub] of Object.entries(entry.subcommands)) {
        client.commands.set(`${entry.data.name}/${subName}`, sub as Command);
        console.log(`[Commands] Loaded: ${entry.data.name} ${subName}`);
      }
    } else if (isContextMenuCommand(entry)) {
      client.contextMenuCommands.set(entry.data.name, entry as ContextMenuCommand);
      console.log(`[Commands] Loaded context menu: ${entry.data.name}`);
    } else {
      client.commands.set((entry as Command).data.name, entry as Command);
      console.log(`[Commands] Loaded: ${(entry as Command).data.name}`);
    }
  }
}
