import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandSubcommandBuilder,
} from "discord.js";
import { Command } from "../types/Command.js";
import { getOrCreateUser, getUserInventory } from "../services/economy.js";
import { T } from "../texts.js";

const MAX_DESC_CHARS = 3900;

export const command: Command = {
  data: new SlashCommandSubcommandBuilder()
    .setName("inventario")
    .setDescription(T.economy.inventario.description),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({ content: T.economy.common.guildOnly, flags: MessageFlags.Ephemeral });
      return;
    }

    const user = await getOrCreateUser(interaction.guildId, interaction.user.id, interaction.user.username);
    const entries = await getUserInventory(interaction.guildId, interaction.user.id);

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setAuthor({ name: interaction.user.username, iconURL: interaction.user.displayAvatarURL() })
      .setTitle(T.economy.inventario.title)
      .setFooter({ text: T.economy.inventario.footer(user.money) });

    if (!entries.length) {
      embed.setDescription(T.economy.inventario.empty);
    } else {
      const lines: string[] = [];
      let truncated = 0;
      for (const it of entries) {
        const header = `${it.emoji || "📦"} **${it.name}** × ${it.quantity}`;
        const body   = it.description ? `\n> ${it.description.split("\n").join("\n> ")}` : "";
        const entry  = `${header}${body}`;
        if (lines.join("\n\n").length + entry.length + 2 > MAX_DESC_CHARS) {
          truncated = entries.length - lines.length;
          break;
        }
        lines.push(entry);
      }
      embed.setDescription(lines.join("\n\n"));
      if (truncated > 0) embed.setFooter({ text: T.economy.inventario.truncatedFooter(user.money, truncated) });
    }

    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};
