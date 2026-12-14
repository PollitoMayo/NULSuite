import {
  ChatInputCommandInteraction,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import { TopLevelCommand } from "../types/Command.js";
import { pickInfoText } from "../services/info.js";

/** `/info` — stand-alone top-level slash command. Registered on its own (not
 *  under the /nul group) so users have a single short entry point. */
export const topLevelCommand: TopLevelCommand = {
  data: new SlashCommandBuilder()
    .setName("info")
    .setDescription("Habla con B.E.L.L."),

  async execute(interaction: ChatInputCommandInteraction) {
    const text = await pickInfoText(interaction.guildId);
    await interaction.reply({ content: text, flags: MessageFlags.Ephemeral });
  },
};
