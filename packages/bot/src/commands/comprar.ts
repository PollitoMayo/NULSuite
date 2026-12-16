import {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandSubcommandBuilder,
} from "discord.js";
import { Command } from "../types/Command.js";
import { buyItem, listGuildItems } from "../services/economy.js";
import { T } from "../texts.js";

export const command: Command = {
  data: new SlashCommandSubcommandBuilder()
    .setName("comprar")
    .setDescription(T.economy.comprar.description)
    .addStringOption((opt) =>
      opt.setName("item")
         .setDescription(T.economy.comprar.optionItemDesc)
         .setRequired(true)
         .setAutocomplete(true),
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
      await interaction.reply({ content: T.economy.common.guildOnly, flags: MessageFlags.Ephemeral });
      return;
    }

    const itemId = interaction.options.getString("item", true);
    const result = await buyItem({
      guildId:   interaction.guildId,
      discordId: interaction.user.id,
      username:  interaction.user.username,
      itemId,
    });

    if (!result.ok) {
      if (result.reason === "ITEM_NOT_FOUND") {
        await interaction.reply({ content: T.economy.comprar.itemGone, flags: MessageFlags.Ephemeral });
        return;
      }
      await interaction.reply({
        content: T.economy.comprar.insufficient(result.need!, result.have!),
        flags:   MessageFlags.Ephemeral,
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setColor(0x3ba55c)
      .setDescription(T.economy.comprar.bought(result.item.emoji || "📦", result.item.name, result.item.price))
      .setFooter({ text: T.economy.comprar.boughtFooter(result.newBalance, result.quantity, result.item.name) });

    await interaction.reply({ embeds: [embed] });
  },
};
