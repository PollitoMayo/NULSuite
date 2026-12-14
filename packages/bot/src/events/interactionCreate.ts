import { ChatInputCommandInteraction, Events, Interaction, MessageFlags } from "discord.js";
import { ExtendedClient } from "../types/ExtendedClient.js";
import { REMIND_BUTTON_PREFIX, handleRemindButton } from "../services/reminders.js";
import { LEADERBOARD_BUTTON_PREFIX, handleLeaderboardButton } from "../commands/leaderboard.js";
import { BATTLES_ENABLED } from "../config.js";

const COMMAND_TIMEOUT_MS = 10_000;

type BattleDispatcher = {
  dispatchBattleInteraction: (interaction: Interaction) => Promise<boolean>;
};

// Conditional CommonJS require: TS does not resolve the string literal in a
// plain `require(...)` call, so the battle module can be excluded from the
// compilation set when BATALLAS_HABILITADAS is off.
const battleDispatcher: BattleDispatcher | null = BATTLES_ENABLED
  ? (require("../battle/dispatcher.js") as BattleDispatcher)
  : null;

function lookupKey(
  group: string | null,
  subcommand: string,
): string {
  return group ? `${group}/${subcommand}` : subcommand;
}

export const event = {
  name: Events.InteractionCreate,
  once: false,
  async execute(interaction: Interaction, client: ExtendedClient) {
    if (interaction.isButton()) {
      const id = interaction.customId;
      try {
        if (battleDispatcher && (await battleDispatcher.dispatchBattleInteraction(interaction))) {
          return;
        }
        if (id.startsWith(REMIND_BUTTON_PREFIX)) {
          await handleRemindButton(interaction);
        } else if (id.startsWith(LEADERBOARD_BUTTON_PREFIX)) {
          await handleLeaderboardButton(interaction);
        }
        // Other button IDs are handled by per-command awaitMessageComponent collectors.
      } catch (error) {
        console.error(`[Button] Error dispatching ${id}:`, error);
      }
      return;
    }

    if (interaction.isStringSelectMenu()) {
      const id = interaction.customId;
      try {
        if (battleDispatcher && (await battleDispatcher.dispatchBattleInteraction(interaction))) {
          return;
        }
      } catch (error) {
        console.error(`[Select] Error dispatching ${id}:`, error);
      }
      return;
    }

    if (interaction.isModalSubmit()) {
      const id = interaction.customId;
      try {
        if (battleDispatcher && (await battleDispatcher.dispatchBattleInteraction(interaction))) {
          return;
        }
      } catch (error) {
        console.error(`[Modal] Error dispatching ${id}:`, error);
      }
      return;
    }

    if (interaction.isMessageContextMenuCommand()) {
      const command = client.contextMenuCommands.get(interaction.commandName);
      if (!command) return;
      try {
        await command.execute(interaction);
      } catch (error) {
        console.error(`[ContextMenu] Error in ${interaction.commandName}:`, error);
        const content = "There was an error executing this command.";
        if (interaction.replied || interaction.deferred) {
          await interaction.followUp({ content, flags: MessageFlags.Ephemeral }).catch(() => null);
        } else {
          await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => null);
        }
      }
      return;
    }

    if (interaction.isAutocomplete()) {
      if (interaction.commandName !== "nul") return;
      const group = interaction.options.getSubcommandGroup(false);
      const subcommand = interaction.options.getSubcommand();
      const command = client.commands.get(lookupKey(group, subcommand));
      if (!command?.autocomplete) return;
      try {
        await command.autocomplete(interaction);
      } catch (error) {
        console.error(`[Autocomplete] Error in /nul ${group ?? ""} ${subcommand}:`, error);
      }
      return;
    }

    if (!interaction.isChatInputCommand()) return;

    let command: { execute: (i: ChatInputCommandInteraction) => Promise<void> } | undefined;
    let label: string;

    if (interaction.commandName === "nul") {
      const group = interaction.options.getSubcommandGroup(false);
      const subcommandOrNull = interaction.options.getSubcommand(false);
      if (!subcommandOrNull) {
        console.warn(`[Commands] /nul invoked without a subcommand`);
        return;
      }
      command = client.commands.get(lookupKey(group, subcommandOrNull));
      label = `/nul ${group ?? ""} ${subcommandOrNull}`;
      if (!command) {
        console.warn(`[Commands] Unknown subcommand: ${label}`);
        return;
      }
    } else {
      command = client.topLevelCommands.get(interaction.commandName);
      label = `/${interaction.commandName}`;
      if (!command) return;
    }

    const deferTimer = setTimeout(async () => {
      if (!interaction.replied && !interaction.deferred) {
        await interaction.deferReply().catch(() => null);
      }
    }, 2000);

    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Command timed out")), COMMAND_TIMEOUT_MS)
    );

    try {
      await Promise.race([command.execute(interaction), timeout]);
    } catch (error) {
      console.error(`[Commands] Error in ${label}:`, error);
      const content =
        error instanceof Error && error.message === "Command timed out"
          ? "This command took too long to respond."
          : "There was an error executing this command.";
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp({ content, flags: MessageFlags.Ephemeral }).catch(() => null);
      } else {
        await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => null);
      }
    } finally {
      clearTimeout(deferTimer);
    }
  },
};
