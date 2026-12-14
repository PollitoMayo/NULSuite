import { readdirSync } from "fs";
import { join } from "path";
import { ExtendedClient } from "../types/ExtendedClient.js";
import {
  isCommandGroup,
  isContextMenuCommand,
  isTopLevelCommand,
  type Command,
  type CommandGroup,
  type CommandModule,
  type ContextMenuCommand,
  type TopLevelCommand,
} from "../types/Command.js";
import {
  BATTLES_ENABLED,
  BATTLE_COMMAND_FILES,
  LEGACY_COMMANDS_ENABLED,
  LEGACY_COMMAND_FILES,
} from "../config.js";

export async function loadCommands(client: ExtendedClient): Promise<void> {
  const commandsPath = join(__dirname, "..", "commands");
  const ext = __filename.endsWith(".ts") ? ".ts" : ".js";
  const commandFiles = readdirSync(commandsPath).filter((f) => f.endsWith(ext));

  for (const file of commandFiles) {
    if (!BATTLES_ENABLED && BATTLE_COMMAND_FILES.has(file)) {
      console.log(`[Commands] Skipping ${file}: BATALLAS_HABILITADAS is off`);
      continue;
    }
    if (!LEGACY_COMMANDS_ENABLED && LEGACY_COMMAND_FILES.has(file)) {
      console.log(`[Commands] Skipping ${file}: COMANDOS_LEGACY_HABILITADOS is off`);
      continue;
    }
    const filePath = join(commandsPath, file);
    const mod = await import(filePath);
    const entries = [mod.command, mod.commandGroup, mod.contextMenuCommand, mod.topLevelCommand]
      .filter((e): e is CommandModule => !!e?.data);
    if (!entries.length) {
      console.warn(`[Commands] Skipping ${file}: missing command/commandGroup/contextMenuCommand/topLevelCommand export`);
      continue;
    }
    for (const entry of entries) {
      if (isCommandGroup(entry)) {
        const group = entry as CommandGroup;
        for (const [subName, sub] of Object.entries(group.subcommands)) {
          client.commands.set(`${group.data.name}/${subName}`, sub as Command);
          console.log(`[Commands] Loaded: ${group.data.name} ${subName}`);
        }
      } else if (isContextMenuCommand(entry)) {
        client.contextMenuCommands.set(entry.data.name, entry as ContextMenuCommand);
        console.log(`[Commands] Loaded context menu: ${entry.data.name}`);
      } else if (isTopLevelCommand(entry)) {
        client.topLevelCommands.set(entry.data.name, entry as TopLevelCommand);
        console.log(`[Commands] Loaded top-level: /${entry.data.name}`);
      } else {
        client.commands.set((entry as Command).data.name, entry as Command);
        console.log(`[Commands] Loaded: ${(entry as Command).data.name}`);
      }
    }
  }
}
