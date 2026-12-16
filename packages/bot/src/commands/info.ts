import {
  ChatInputCommandInteraction,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import { TopLevelCommand } from "../types/Command.js";
import { pickInfoText } from "../services/info.js";

export const topLevelCommand: TopLevelCommand = {
  data: new SlashCommandBuilder()
    .setName("info")
    .setDescription("Habla con B.E.L.L."),

  async execute(interaction: ChatInputCommandInteraction) {
    const text = await pickInfoText(interaction.guildId);
    await interaction.reply({ content: text, flags: MessageFlags.Ephemeral });
  },
};
