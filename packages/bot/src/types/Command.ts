import {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  ContextMenuCommandBuilder,
  MessageContextMenuCommandInteraction,
  SlashCommandBuilder,
  SlashCommandSubcommandBuilder,
  SlashCommandSubcommandGroupBuilder,
} from "discord.js";

export interface Command {
  data: SlashCommandSubcommandBuilder;
  execute(interaction: ChatInputCommandInteraction): Promise<void>;
  autocomplete?(interaction: AutocompleteInteraction): Promise<void>;
}

export interface CommandGroup {
  data: SlashCommandSubcommandGroupBuilder;
  subcommands: Record<string, Command>;
}

export interface ContextMenuCommand {
  data: ContextMenuCommandBuilder;
  execute(interaction: MessageContextMenuCommandInteraction): Promise<void>;
}

/** Stand-alone top-level slash command (e.g. `/info`), registered outside of
 *  the `/nul` group. Modules may export this alongside a regular `Command` so
 *  the same handler responds to both `/info` and `/nul info`. */
export interface TopLevelCommand {
  data: SlashCommandBuilder;
  execute(interaction: ChatInputCommandInteraction): Promise<void>;
}

export type CommandModule =
  | Command
  | CommandGroup
  | ContextMenuCommand
  | TopLevelCommand;

export function isCommandGroup(m: CommandModule): m is CommandGroup {
  return "subcommands" in m;
}

export function isContextMenuCommand(m: CommandModule): m is ContextMenuCommand {
  // ContextMenuCommandBuilder exposes `.type` on the builder instance
  // (2=User, 3=Message); SlashCommand(Sub)Builder don't. Duck-typed to avoid
  // instanceof issues when discord.js is loaded through pnpm's symlinks.
  const t = (m.data as unknown as { type?: unknown }).type;
  return typeof t === "number";
}

export function isTopLevelCommand(m: CommandModule): m is TopLevelCommand {
  // SlashCommandBuilder exposes `addSubcommand`; SlashCommandSubcommandBuilder
  // does not. Duck-typed for the same pnpm-symlink reason as above.
  return typeof (m.data as unknown as { addSubcommand?: unknown }).addSubcommand === "function";
}
