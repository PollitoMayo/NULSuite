import {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  ContextMenuCommandBuilder,
  MessageContextMenuCommandInteraction,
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

export type CommandModule = Command | CommandGroup | ContextMenuCommand;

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
