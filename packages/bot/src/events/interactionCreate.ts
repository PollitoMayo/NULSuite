import { ChatInputCommandInteraction, Events, Interaction, MessageFlags } from "discord.js";
import { ExtendedClient } from "../types/ExtendedClient.js";
import { REMIND_BUTTON_PREFIX, handleRemindButton } from "../services/reminders.js";
import { RANKING_BUTTON_PREFIX, handleRankingButton } from "../commands/ranking.js";
import { SHOP_BUTTON_PREFIX, handleShopButton } from "../commands/tienda.js";
import { INVENTORY_BUTTON_PREFIX, handleInventoryButton } from "../commands/inventario.js";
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
        } else if (id.startsWith(RANKING_BUTTON_PREFIX)) {
          await handleRankingButton(interaction);
        } else if (id.startsWith(SHOP_BUTTON_PREFIX)) {
          await handleShopButton(interaction);
        } else if (id.startsWith(INVENTORY_BUTTON_PREFIX)) {
          await handleInventoryButton(interaction);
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
        const content = "Hubo un error al ejecutar el comando.";
        if (interaction.replied || interaction.deferred) {
          await interaction.followUp({ content, flags: MessageFlags.Ephemeral }).catch(() => null);
        } else {
          await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => null);
        }
      }
      return;
    }

    if (interaction.isAutocomplete()) {
      const command = interaction.commandName === "nul"
        ? client.commands.get(lookupKey(
            interaction.options.getSubcommandGroup(false),
            interaction.options.getSubcommand(),
          ))
        : client.topLevelCommands.get(interaction.commandName);
      if (!command?.autocomplete) return;
      try {
        await command.autocomplete(interaction);
      } catch (error) {
        console.error(`[Autocomplete] Error in /${interaction.commandName}:`, error);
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
          ? "El comando tardó demasiado en responder."
          : "Hubo un error al ejecutar el comando.";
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
