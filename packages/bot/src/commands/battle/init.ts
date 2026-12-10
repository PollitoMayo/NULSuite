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

export const init: Command = {
  data: new SlashCommandSubcommandBuilder()
    .setName("init")
    .setDescription("Inicia una batalla en este canal eligiendo el nombre de cada bando"),

  async execute(interaction: ChatInputCommandInteraction) {
    const channel = interaction.channel;
    if (!isBattleChannel(channel)) {
      await interaction.reply({
        content: "Este comando solo puede usarse en un canal de texto o hilo del servidor.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const modal = new ModalBuilder()
      .setCustomId(INIT_MODAL_ID)
      .setTitle("Nombrar los bandos")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId(INIT_MODAL_LABEL_A)
            .setLabel("Nombre del Bando A")
            .setStyle(TextInputStyle.Short)
            .setPlaceholder("p. ej. Rojos")
            .setRequired(false)
            .setMaxLength(24),
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId(INIT_MODAL_LABEL_B)
            .setLabel("Nombre del Bando B")
            .setStyle(TextInputStyle.Short)
            .setPlaceholder("p. ej. Azules")
            .setRequired(false)
            .setMaxLength(24),
        ),
      );

    await interaction.showModal(modal);
  },
};
