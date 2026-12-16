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
    .setName("billetera")
    .setDescription(T.economy.billetera.description),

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
          name:  T.economy.billetera.rankField,
          value: rank !== null ? T.economy.billetera.rank(rank) : T.economy.billetera.unranked,
        },
        {
          name:  T.economy.billetera.moneyField,
          value: T.economy.billetera.money(user.money),
        },
      );

    await interaction.reply({ embeds: [embed] });
  },
};
