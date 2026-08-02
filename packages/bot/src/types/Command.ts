import {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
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

export type CommandModule = Command | CommandGroup;

export function isCommandGroup(m: CommandModule): m is CommandGroup {
  return "subcommands" in m;
}
