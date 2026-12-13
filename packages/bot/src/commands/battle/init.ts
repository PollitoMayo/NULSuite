import {
  ActionRowBuilder,
  ChatInputCommandInteraction,
  MessageFlags,
  ModalBuilder,
  SlashCommandSubcommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import type { Command } from "../../types/Command.js";
import { isBattleChannel } from "../../battle/embed.js";
import {
  INIT_MODAL_ID,
  INIT_MODAL_LABEL_A,
  INIT_MODAL_LABEL_B,
} from "../../battle/constants.js";
import { T } from "../../texts.js";

export const init: Command = {
  data: new SlashCommandSubcommandBuilder()
    .setName("init")
    .setDescription(T.commands.battle.initDescription),

  async execute(interaction: ChatInputCommandInteraction) {
    const channel = interaction.channel;
    if (!isBattleChannel(channel)) {
      await interaction.reply({
        content: T.commands.battle.initChannelOnly,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const modal = new ModalBuilder()
      .setCustomId(INIT_MODAL_ID)
      .setTitle(T.battle.setup.modalTitle)
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId(INIT_MODAL_LABEL_A)
            .setLabel(T.battle.setup.modalLabelSideA)
            .setStyle(TextInputStyle.Short)
            .setPlaceholder(T.battle.setup.modalPlaceholderA)
            .setRequired(false)
            .setMaxLength(24),
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId(INIT_MODAL_LABEL_B)
            .setLabel(T.battle.setup.modalLabelSideB)
            .setStyle(TextInputStyle.Short)
            .setPlaceholder(T.battle.setup.modalPlaceholderB)
            .setRequired(false)
            .setMaxLength(24),
        ),
      );

    await interaction.showModal(modal);
  },
};
