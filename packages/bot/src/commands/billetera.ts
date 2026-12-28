import {
  ChatInputCommandInteraction,
  ContainerBuilder,
  MessageFlags,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SlashCommandBuilder,
  TextDisplayBuilder,
} from "discord.js";
import { TopLevelCommand } from "../types/Command.js";
import { getLastTransactionAt, getOrCreateUser, getUserRank } from "../services/economy.js";
import { T } from "../texts.js";
import { COLOR_PRIMARY } from "../theme.js";
import { buildErrorContainer } from "./usar.js";

const divider = () =>
  new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);

export const topLevelCommand: TopLevelCommand = {
  data: new SlashCommandBuilder()
    .setName("billetera")
    .setDescription(T.economy.billetera.description),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(T.economy.common.guildOnly)],
      });
      return;
    }

    const W = T.economy.billetera;
    const { user: target } = interaction;
    const user = await getOrCreateUser(interaction.guildId, target.id, target.username);
    const [rank, lastTxAt] = await Promise.all([
      getUserRank(interaction.guildId, target.id),
      getLastTransactionAt(user.id),
    ]);

    const container = new ContainerBuilder()
      .setAccentColor(COLOR_PRIMARY)
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(W.header))
      .addSeparatorComponents(divider())
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `${W.balance(user.money)}\n${lastTxAt ? W.lastTx(lastTxAt) : W.noTx}`,
        ),
      )
      .addSeparatorComponents(divider())
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(rank !== null ? W.rank(rank) : W.unranked),
      );

    await interaction.reply({
      flags:      MessageFlags.IsComponentsV2,
      components: [container],
    });
  },
};
