import { readdirSync } from "fs";
import { join } from "path";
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
import { buildCommandBody, putCommands } from "./services/registerCommands.js";

// El bot ya registra los comandos al arrancar; este script sirve para
// hacerlo a mano sin reiniciarlo. Ambos usan las descripciones del panel.

(async () => {
  const commandsPath = join(__dirname, "commands");
  const ext = __filename.endsWith(".ts") ? ".ts" : ".js";
  const commandFiles = readdirSync(commandsPath).filter((f) => f.endsWith(ext));

  const contextMenuDefs: CommandModule[] = [];
  const topLevelDefs:    CommandModule[] = [];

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
        contextMenuDefs.push(entry);
        console.log(`[Deploy] Added context menu command: ${entry.data.name}`);
      } else if (isTopLevelCommand(entry)) {
        topLevelDefs.push(entry);
        console.log(`[Deploy] Added top-level command: /${entry.data.name}`);
      }
    }
  }

  const body  = await buildCommandBody([...contextMenuDefs, ...topLevelDefs]);
  const where = await putCommands(body);
  console.log(`[Deploy] Registered ${contextMenuDefs.length} context menu + ${topLevelDefs.length} top-level command(s) in ${where}`);
  process.exit(0); // cierra el pool de la base
})();
