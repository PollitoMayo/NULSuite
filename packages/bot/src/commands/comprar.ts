import {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandSubcommandBuilder,
} from "discord.js";
import { Command } from "../types/Command.js";
import { buyItem, listGuildItems } from "../services/economy.js";

export const command: Command = {
  data: new SlashCommandSubcommandBuilder()
    .setName("comprar")
    .setDescription("Compra un item de la tienda")
    .addStringOption((opt) =>
      opt.setName("item")
         .setDescription("Item que quieres comprar")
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
      await interaction.reply({ content: "Este comando solo funciona en un servidor.", flags: MessageFlags.Ephemeral });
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
        await interaction.reply({ content: "Ese item ya no existe.", flags: MessageFlags.Ephemeral });
        return;
      }
      await interaction.reply({
        content: `No te alcanza. Necesitas **${result.need} 🪙** y tienes **${result.have} 🪙**.`,
        flags:   MessageFlags.Ephemeral,
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setColor(0x3ba55c)
      .setDescription(`${result.item.emoji || "📦"} Has comprado **${result.item.name}** por 🪙 ${result.item.price}.`)
      .setFooter({ text: `Balance: ${result.newBalance} 🪙 · Inventario: ${result.quantity} × ${result.item.name}` });

    await interaction.reply({ embeds: [embed] });
  },
};
