import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandSubcommandBuilder,
} from "discord.js";
import { Command } from "../types/Command.js";
import { listGuildItems } from "../services/economy.js";

const MAX_DESC_CHARS = 3900;

export const command: Command = {
  data: new SlashCommandSubcommandBuilder()
    .setName("tienda")
    .setDescription("Muestra los items disponibles para comprar"),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({ content: "Este comando solo funciona en un servidor.", flags: MessageFlags.Ephemeral });
      return;
    }

    const items = await listGuildItems(interaction.guildId);

    const embed = new EmbedBuilder()
      .setTitle("🛒 Tienda")
      .setColor(0xfaa61a);

    if (items.length === 0) {
      embed.setDescription("La tienda está vacía por ahora.");
    } else {
      const lines: string[] = [];
      let truncated = 0;
      for (const it of items) {
        const header = `${it.emoji || "📦"} **${it.name}** — 🪙 ${it.price}`;
        const body   = it.description ? `\n> ${it.description.split("\n").join("\n> ")}` : "";
        const entry  = `${header}${body}`;
        if (lines.join("\n\n").length + entry.length + 2 > MAX_DESC_CHARS) {
          truncated = items.length - lines.length;
          break;
        }
        lines.push(entry);
      }
      embed.setDescription(lines.join("\n\n"));
      if (truncated > 0) embed.setFooter({ text: `+${truncated} items más — usa /nul comprar para verlos en el autocompletado` });
      else embed.setFooter({ text: "Usa /nul comprar para adquirir un item" });
    }

    await interaction.reply({ embeds: [embed] });
  },
};
