import {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandSubcommandBuilder,
} from "discord.js";
import { Command } from "../types/Command.js";
import { getUserInventory, useItem } from "../services/economy.js";

export const command: Command = {
  data: new SlashCommandSubcommandBuilder()
    .setName("usar")
    .setDescription("Usa un item de tu inventario")
    .addStringOption((opt) =>
      opt.setName("item")
         .setDescription("Item que quieres usar")
         .setRequired(true)
         .setAutocomplete(true),
    ),

  async autocomplete(interaction: AutocompleteInteraction) {
    if (!interaction.guildId) { await interaction.respond([]); return; }
    const focused = interaction.options.getFocused().toLowerCase();
    const items = await getUserInventory(interaction.guildId, interaction.user.id);
    const filtered = items
      .filter((it) => !focused || it.name.toLowerCase().includes(focused))
      .slice(0, 25)
      .map((it) => ({
        name:  `${it.emoji ? it.emoji + " " : ""}${it.name} × ${it.quantity}`.slice(0, 100),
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
    const result = await useItem({
      guildId:   interaction.guildId,
      discordId: interaction.user.id,
      username:  interaction.user.username,
      itemId,
    });

    if (!result.ok) {
      const msg = result.reason === "NOT_OWNED"
        ? "No tienes ese item en tu inventario."
        : "Ese item ya no existe.";
      await interaction.reply({ content: msg, flags: MessageFlags.Ephemeral });
      return;
    }

    const remainingNote = result.remaining > 0
      ? `Te quedan ${result.remaining} × ${result.item.name}.`
      : `Ese era el último.`;

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setDescription(`${result.item.emoji || "📦"} Has usado **${result.item.name}**.`)
      .setFooter({ text: remainingNote });

    await interaction.reply({ embeds: [embed] });
  },
};
