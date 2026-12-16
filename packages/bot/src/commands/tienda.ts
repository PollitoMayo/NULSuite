import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandSubcommandBuilder,
} from "discord.js";
import { Command } from "../types/Command.js";
import { listGuildItems } from "../services/economy.js";
import { T } from "../texts.js";

const MAX_DESC_CHARS = 3900;

export const command: Command = {
  data: new SlashCommandSubcommandBuilder()
    .setName("tienda")
    .setDescription(T.economy.tienda.description),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({ content: T.economy.common.guildOnly, flags: MessageFlags.Ephemeral });
      return;
    }

    const items = await listGuildItems(interaction.guildId);

    const embed = new EmbedBuilder()
      .setTitle(T.economy.tienda.title)
      .setColor(0xfaa61a);

    if (items.length === 0) {
      embed.setDescription(T.economy.tienda.empty);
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
      if (truncated > 0) embed.setFooter({ text: T.economy.tienda.truncatedFooter(truncated) });
      else embed.setFooter({ text: T.economy.tienda.defaultFooter });
    }

    await interaction.reply({ embeds: [embed] });
  },
};
