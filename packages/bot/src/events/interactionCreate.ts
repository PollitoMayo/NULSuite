import { Events, Interaction, MessageFlags } from "discord.js";
import { ExtendedClient } from "../types/ExtendedClient.js";
import { REMIND_BUTTON_PREFIX, handleRemindButton } from "../services/reminders.js";
import { RANKING_BUTTON_PREFIX, handleRankingButton } from "../commands/ranking.js";
import { SHOP_BUTTON_PREFIX, handleShopButton } from "../commands/tienda.js";
import { INVENTORY_BUTTON_PREFIX, handleInventoryButton } from "../commands/inventario.js";
import { buildErrorContainer } from "../commands/usar.js";
import { BATTLES_ENABLED } from "../config.js";
import { buildWrongChannelContainer, getCommandChannels } from "../services/commandChannels.js";
import { T } from "../texts.js";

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
        const payload = {
          flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
          components: [buildErrorContainer("Hubo un error al ejecutar el comando.")],
        };
        if (interaction.replied || interaction.deferred) {
          await interaction.followUp(payload).catch(() => null);
        } else {
          await interaction.reply(payload).catch(() => null);
        }
      }
      return;
    }

    if (interaction.isAutocomplete()) {
      const command = client.topLevelCommands.get(interaction.commandName);
      if (!command?.autocomplete) return;
      try {
        await command.autocomplete(interaction);
      } catch (error) {
        console.error(`[Autocomplete] Error in /${interaction.commandName}:`, error);
      }
      return;
    }

    if (!interaction.isChatInputCommand()) return;

    const command = client.topLevelCommands.get(interaction.commandName);
    const label = `/${interaction.commandName}`;
    if (!command) return;

    // Canales asignados desde el panel. Los hilos cuentan como su canal padre.
    if (interaction.guildId) {
      const allowed = await getCommandChannels(interaction.guildId, interaction.commandName).catch((err) => {
        console.error(`[Commands] Channel lookup failed for ${label}:`, err);
        return [] as string[];
      });
      const here = interaction.channel;
      const parentId = here && "parentId" in here && here.isThread() ? here.parentId : null;
      const inAllowed = allowed.includes(interaction.channelId) || (!!parentId && allowed.includes(parentId));
      if (allowed.length && !inAllowed) {
        await interaction.reply({
          // Público por ahora; más adelante se volverá efímero.
          flags:      MessageFlags.IsComponentsV2,
          components: [buildWrongChannelContainer(T.commands.wrongChannel(allowed))],
        }).catch(() => null);
        return;
      }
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
      const message =
        error instanceof Error && error.message === "Command timed out"
          ? "El comando tardó demasiado en responder."
          : "Hubo un error al ejecutar el comando.";
      const payload = {
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(message)],
      };
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(payload).catch(() => null);
      } else {
        await interaction.reply(payload).catch(() => null);
      }
    } finally {
      clearTimeout(deferTimer);
    }
  },
};
