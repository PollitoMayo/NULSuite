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
    .setName("work")
    .setDescription("Trabaja y gana monedas"),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({ content: "Este comando solo funciona en un servidor.", flags: MessageFlags.Ephemeral });
      return;
    }

    const result = await runEconomyCommand({
      guildId:   interaction.guildId,
      discordId: interaction.user.id,
      username:  interaction.user.username,
      kind:      "WORK",
    });

    if (result.outcome === "COOLDOWN") {
      const dueUnix = Math.floor((Date.now() + result.remainingMs) / 1000);
      await interaction.reply({
        content:    `Aún estás cansado. Vuelve <t:${dueUnix}:R>.`,
        flags:      MessageFlags.Ephemeral,
        components: [buildRemindButtonRow("WORK", interaction.user.id)],
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setColor(0x3ba55c)
      .setDescription(result.text)
      .setFooter({ text: `Balance: ${result.newBalance} monedas` });

    await interaction.reply({
      embeds:     [embed],
      components: [buildRemindButtonRow("WORK", interaction.user.id)],
    });
  },
};
