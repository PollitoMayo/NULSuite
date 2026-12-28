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
import { COLOR_PRIMARY, COLOR_SECONDARY } from "../theme.js";
import { buildErrorContainer } from "./usar.js";

/** Aviso efímero de B.E.L.L. cuando el usuario supera `RICH_LIMIT`. Se
 *  comparte entre `/chambear` y `/crimen`. */
export function buildTooRichContainer(balance: number): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(COLOR_SECONDARY)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(T.economy.common.tooRichTitle))
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(T.economy.common.tooRich(balance)));
}

export const topLevelCommand: TopLevelCommand = {
  data: new SlashCommandBuilder()
    .setName("chambear")
    .setDescription(T.economy.chambear.description),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(T.economy.common.guildOnly)],
      });
      return;
    }

    const result = await runEconomyCommand({
      guildId:   interaction.guildId,
      discordId: interaction.user.id,
      username:  interaction.user.username,
      kind:      "WORK",
    });

    if (result.outcome === "TOO_RICH") {
      await interaction.reply({
        // Público por ahora; más adelante se volverá efímero.
        flags:      MessageFlags.IsComponentsV2,
        components: [buildTooRichContainer(result.balance)],
      });
      return;
    }

    if (result.outcome === "COOLDOWN") {
      const dueUnix = Math.floor((Date.now() + result.remainingMs) / 1000);
      const cooldownContainer = new ContainerBuilder()
        .setAccentColor(COLOR_SECONDARY)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(T.economy.chambear.cooldown(dueUnix)),
        )
        .addSeparatorComponents(
          new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small),
        )
        .addActionRowComponents(buildRemindButtonRow("WORK", interaction.user.id));
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [cooldownContainer],
      });
      return;
    }

    const container = new ContainerBuilder()
      .setAccentColor(COLOR_PRIMARY)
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
