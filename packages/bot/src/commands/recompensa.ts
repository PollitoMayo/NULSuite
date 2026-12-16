import {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandSubcommandBuilder,
} from "discord.js";
import { Command } from "../types/Command.js";
import { grantReward, listRewards } from "../services/economy.js";
import { isBotAdmin } from "../config.js";
import { T } from "../texts.js";

export const command: Command = {
  data: new SlashCommandSubcommandBuilder()
    .setName("recompensa")
    .setDescription(T.economy.recompensa.description)
    .addStringOption((opt) =>
      opt.setName("recompensa")
         .setDescription(T.economy.recompensa.optionRewardDesc)
         .setRequired(true)
         .setAutocomplete(true),
    )
    .addUserOption((opt) =>
      opt.setName("usuario")
         .setDescription(T.economy.recompensa.optionUserDesc)
         .setRequired(true),
    ),

  async autocomplete(interaction: AutocompleteInteraction) {
    if (!interaction.guildId) { await interaction.respond([]); return; }
    if (!isBotAdmin(interaction.user.id)) { await interaction.respond([]); return; }
    const focused = interaction.options.getFocused().toLowerCase();
    const rewards = await listRewards(interaction.guildId);
    const filtered = rewards
      .filter((r) => !focused || r.name.toLowerCase().includes(focused))
      .slice(0, 25)
      .map((r) => {
        const parts: string[] = [];
        if (r.money > 0) parts.push(`${r.money} 🪙`);
        if (r.items.length) parts.push(`${r.items.length} items`);
        const suffix = parts.length ? ` — ${parts.join(" · ")}` : "";
        return { name: `${r.name}${suffix}`.slice(0, 100), value: r.id };
      });
    await interaction.respond(filtered);
  },

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({ content: T.economy.common.guildOnly, flags: MessageFlags.Ephemeral });
      return;
    }
    if (!isBotAdmin(interaction.user.id)) {
      await interaction.reply({ content: T.economy.recompensa.noPermission, flags: MessageFlags.Ephemeral });
      return;
    }

    const rewardId = interaction.options.getString("recompensa", true);
    const target   = interaction.options.getUser("usuario", true);
    if (target.bot) {
      await interaction.reply({ content: T.economy.recompensa.botCantReceive, flags: MessageFlags.Ephemeral });
      return;
    }

    const result = await grantReward({
      guildId:         interaction.guildId,
      rewardId,
      targetDiscordId: target.id,
      targetUsername:  target.username,
      fromDiscordId:   interaction.user.id,
      fromUsername:    interaction.user.username,
    });

    if (!result.ok) {
      await interaction.reply({ content: T.economy.recompensa.rewardGone, flags: MessageFlags.Ephemeral });
      return;
    }

    const { reward, newBalance } = result;
    const lines: string[] = [];
    if (reward.money > 0) lines.push(T.economy.recompensa.moneyLine(reward.money));
    for (const it of reward.items) {
      lines.push(`${it.item.emoji || "📦"} **${it.item.name}** × ${it.quantity}`);
    }
    if (!lines.length) lines.push(T.economy.recompensa.emptyReward);

    const embed = new EmbedBuilder()
      .setColor(0xfaa61a)
      .setAuthor({ name: target.username, iconURL: target.displayAvatarURL() })
      .setTitle(T.economy.recompensa.title(reward.name))
      .setDescription(T.economy.recompensa.deliveredTo(target.toString(), lines.join("\n")))
      .setFooter({ text: T.economy.recompensa.footer(interaction.user.username, newBalance) });

    if (reward.description) embed.addFields({ name: T.economy.recompensa.descriptionField, value: reward.description });

    await interaction.reply({ embeds: [embed] });
  },
};
