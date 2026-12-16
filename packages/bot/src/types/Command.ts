import {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  ContextMenuCommandBuilder,
  MessageContextMenuCommandInteraction,
  SlashCommandBuilder,
  SlashCommandOptionsOnlyBuilder,
  SlashCommandSubcommandsOnlyBuilder,
} from "discord.js";

export interface ContextMenuCommand {
  data: ContextMenuCommandBuilder;
  execute(interaction: MessageContextMenuCommandInteraction): Promise<void>;
}

/** Stand-alone top-level slash command (e.g. `/info`). */
export interface TopLevelCommand {
  // After `.addXxxOption()` / `.addSubcommand()` the fluent builder narrows to
  // one of these subtypes; at runtime it's still the same SlashCommandBuilder
  // instance, which is what `isTopLevelCommand` duck-types against.
  data: SlashCommandBuilder | SlashCommandOptionsOnlyBuilder | SlashCommandSubcommandsOnlyBuilder;
  execute(interaction: ChatInputCommandInteraction): Promise<void>;
  autocomplete?(interaction: AutocompleteInteraction): Promise<void>;
}

export type CommandModule = ContextMenuCommand | TopLevelCommand;

export function isContextMenuCommand(m: CommandModule): m is ContextMenuCommand {
  // ContextMenuCommandBuilder exposes `.type` on the builder instance
  // (2=User, 3=Message); SlashCommandBuilder doesn't. Duck-typed to avoid
  // instanceof issues when discord.js is loaded through pnpm's symlinks.
  const t = (m.data as unknown as { type?: unknown }).type;
  return typeof t === "number";
}

export function isTopLevelCommand(m: CommandModule): m is TopLevelCommand {
  // SlashCommandBuilder exposes `addSubcommand`. Duck-typed for the same
  // pnpm-symlink reason as above.
  return typeof (m.data as unknown as { addSubcommand?: unknown }).addSubcommand === "function";
}
