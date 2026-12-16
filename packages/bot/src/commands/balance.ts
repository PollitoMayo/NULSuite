import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import { TopLevelCommand } from "../types/Command.js";
import { getOrCreateUser, getUserRank } from "../services/economy.js";
import { T } from "../texts.js";

export const topLevelCommand: TopLevelCommand = {
  data: new SlashCommandBuilder()
    .setName("balance")
    .setDescription(T.economy.balance.description),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({ content: T.economy.common.guildOnly, flags: MessageFlags.Ephemeral });
      return;
    }

    const { user: target } = interaction;
    const user = await getOrCreateUser(interaction.guildId, target.id, target.username);
    const rank = await getUserRank(interaction.guildId, target.id);

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setAuthor({ name: target.username, iconURL: target.displayAvatarURL() })
      .addFields(
        {
          name:  T.economy.balance.rankField,
          value: rank !== null ? T.economy.balance.rank(rank) : T.economy.balance.unranked,
        },
        {
          name:  T.economy.balance.moneyField,
          value: T.economy.balance.money(user.money),
        },
      );

    await interaction.reply({ embeds: [embed] });
  },
};
