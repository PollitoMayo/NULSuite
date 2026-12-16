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
import { runEconomyCommand } from "../services/economy.js";
import { buildRemindButtonRow } from "../services/reminders.js";
import { T } from "../texts.js";

export const topLevelCommand: TopLevelCommand = {
  data: new SlashCommandBuilder()
    .setName("chambear")
    .setDescription(T.economy.chambear.description),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({ content: T.economy.common.guildOnly, flags: MessageFlags.Ephemeral });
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
        content:    T.economy.chambear.cooldown(dueUnix),
        flags:      MessageFlags.Ephemeral,
        components: [buildRemindButtonRow("WORK", interaction.user.id)],
      });
      return;
    }

    const container = new ContainerBuilder()
      .setAccentColor(0x3ba55c)
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(result.text))
      .addSeparatorComponents(
        new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small),
      )
      .addActionRowComponents(buildRemindButtonRow("WORK", interaction.user.id));

    await interaction.reply({
      flags:      MessageFlags.IsComponentsV2,
      components: [container],
    });
  },
};
