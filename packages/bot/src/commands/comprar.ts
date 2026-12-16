import {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import { TopLevelCommand } from "../types/Command.js";
import { buyItem, listGuildItems } from "../services/economy.js";
import { T } from "../texts.js";
import { buildBoughtContainer, buildInsufficientContainer } from "./tienda.js";
import { buildErrorContainer } from "./usar.js";

const DEFAULT_ITEM_EMOJI = "📦";

export const topLevelCommand: TopLevelCommand = {
  data: new SlashCommandBuilder()
    .setName("comprar")
    .setDescription(T.economy.comprar.description)
    .addStringOption((opt) =>
      opt.setName("item")
         .setDescription(T.economy.comprar.optionItemDesc)
         .setRequired(true)
         .setAutocomplete(true),
    )
    .addIntegerOption((opt) =>
      opt.setName("cantidad")
         .setDescription(T.economy.comprar.optionQuantityDesc)
         .setMinValue(1)
         .setMaxValue(100),
    ),

  async autocomplete(interaction: AutocompleteInteraction) {
    if (!interaction.guildId) { await interaction.respond([]); return; }
    const focused = interaction.options.getFocused().toLowerCase();
    const items = await listGuildItems(interaction.guildId);
    const filtered = items
      .filter((it) => !focused || it.name.toLowerCase().includes(focused))
      .slice(0, 25)
      .map((it) => ({
        name:  `${it.emoji ? it.emoji + " " : ""}${it.name} — ${it.price} 🪙`.slice(0, 100),
        value: it.id,
      }));
    await interaction.respond(filtered);
  },

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(T.economy.common.guildOnly)],
      });
      return;
    }

    const itemId   = interaction.options.getString("item", true);
    const quantity = interaction.options.getInteger("cantidad") ?? 1;

    const result = await buyItem({
      guildId:   interaction.guildId,
      discordId: interaction.user.id,
      username:  interaction.user.username,
      itemId,
      quantity,
    });

    if (!result.ok) {
      if (result.reason === "ITEM_NOT_FOUND") {
        await interaction.reply({
          flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
          components: [buildErrorContainer(T.economy.tienda.itemGone)],
        });
        return;
      }
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildInsufficientContainer(result.need!, result.have!)],
      });
      return;
    }

    await interaction.reply({
      flags:      MessageFlags.IsComponentsV2,
      components: [buildBoughtContainer(result.item.emoji || DEFAULT_ITEM_EMOJI, result.item.name, result.bought)],
    });
  },
};
