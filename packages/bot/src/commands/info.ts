import {
  ChatInputCommandInteraction,
  ContainerBuilder,
  MessageFlags,
  SlashCommandBuilder,
  TextDisplayBuilder,
} from "discord.js";
import { TopLevelCommand } from "../types/Command.js";
import { pickInfoText } from "../services/info.js";
import { COLOR_PRIMARY } from "../theme.js";

export const topLevelCommand: TopLevelCommand = {
  data: new SlashCommandBuilder()
    .setName("info")
    .setDescription("Habla con B.E.L.L."),

  async execute(interaction: ChatInputCommandInteraction) {
    const text = await pickInfoText(interaction.guildId);
    const container = new ContainerBuilder()
      .setAccentColor(COLOR_PRIMARY)
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(text));
    await interaction.reply({
      flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
      components: [container],
    });
  },
};
