import { Events, Interaction, MessageFlags } from "discord.js";
import { ExtendedClient } from "../types/ExtendedClient.js";
import {
  INIT_MODAL_ID,
  TURN_ATTACK_BUTTON_PREFIX,
  TURN_ESCAPE_BUTTON_PREFIX,
  TURN_MOVE_SELECT_PREFIX,
  TURN_POST_BUTTON_PREFIX,
  TURN_INFO_BUTTON_PREFIX,
} from "../battle/constants.js";
import {
  INIT_SIDE_BUTTON_PREFIX,
  INIT_CHAR_SELECT_PREFIX,
  INIT_START_BUTTON_ID,
  handleInitSideButton,
  handleInitCharSelect,
  handleInitStartButton,
  handleInitModalSubmit,
} from "../battle/init-components.js";
import {
  handleTurnAttackButton,
  handleTurnEscapeButton,
  handleTurnPostButton,
} from "../battle/turn-components.js";
import { handleTurnMoveSelect, handleTurnInfoButton } from "../battle/turn-attack.js";

const COMMAND_TIMEOUT_MS = 10_000;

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
        if (id.startsWith(INIT_SIDE_BUTTON_PREFIX)) {
          await handleInitSideButton(interaction);
        } else if (id === INIT_START_BUTTON_ID) {
          await handleInitStartButton(interaction);
        } else if (id.startsWith(TURN_ATTACK_BUTTON_PREFIX)) {
          await handleTurnAttackButton(interaction);
        } else if (id.startsWith(TURN_ESCAPE_BUTTON_PREFIX)) {
          await handleTurnEscapeButton(interaction);
        } else if (id.startsWith(TURN_POST_BUTTON_PREFIX)) {
          await handleTurnPostButton(interaction);
        } else if (id.startsWith(TURN_INFO_BUTTON_PREFIX)) {
          await handleTurnInfoButton(interaction);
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
        if (id.startsWith(INIT_CHAR_SELECT_PREFIX)) {
          await handleInitCharSelect(interaction);
        } else if (id.startsWith(TURN_MOVE_SELECT_PREFIX)) {
          await handleTurnMoveSelect(interaction);
        }
      } catch (error) {
        console.error(`[Select] Error dispatching ${id}:`, error);
      }
      return;
    }

    if (interaction.isModalSubmit()) {
      const id = interaction.customId;
      try {
        if (id === INIT_MODAL_ID) {
          await handleInitModalSubmit(interaction);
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
    if (interaction.commandName !== "nul") return;

    const group = interaction.options.getSubcommandGroup(false);
    const subcommand = interaction.options.getSubcommand();
    const command = client.commands.get(lookupKey(group, subcommand));
    if (!command) {
      console.warn(`[Commands] Unknown subcommand: /nul ${group ?? ""} ${subcommand}`);
      return;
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
      console.error(`[Commands] Error in /nul ${group ?? ""} ${subcommand}:`, error);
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
