import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandSubcommandBuilder,
} from "discord.js";
import { Command } from "../types/Command.js";
import { runEconomyCommand } from "../services/economy.js";
import { buildRemindButtonRow } from "../services/reminders.js";

export const command: Command = {
  data: new SlashCommandSubcommandBuilder()
    .setName("crime")
    .setDescription("Comete un crimen y arriésgate a ganar (o perder) monedas"),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({ content: "Este comando solo funciona en un servidor.", flags: MessageFlags.Ephemeral });
      return;
    }

    const result = await runEconomyCommand({
      guildId:   interaction.guildId,
      discordId: interaction.user.id,
      username:  interaction.user.username,
      kind:      "CRIME",
    });

    if (result.outcome === "COOLDOWN") {
      const dueUnix = Math.floor((Date.now() + result.remainingMs) / 1000);
      await interaction.reply({
        content:    `Las aguas aún están agitadas. Vuelve <t:${dueUnix}:R>.`,
        flags:      MessageFlags.Ephemeral,
        components: [buildRemindButtonRow("CRIME", interaction.user.id)],
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setColor(result.outcome === "SUCCESS" ? 0xfaa61a : 0xed4245)
      .setDescription(result.text)
      .setFooter({ text: `Balance: ${result.newBalance} monedas` });

    await interaction.reply({
      embeds:     [embed],
      components: [buildRemindButtonRow("CRIME", interaction.user.id)],
    });
  },
};
