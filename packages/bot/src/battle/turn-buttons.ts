import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import {
  TURN_ATTACK_BUTTON_PREFIX,
  TURN_ESCAPE_BUTTON_PREFIX,
} from "./constants.js";

export function buildTurnActionRow(battleId: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${TURN_ATTACK_BUTTON_PREFIX}${battleId}`)
      .setLabel("Atacar")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`${TURN_ESCAPE_BUTTON_PREFIX}${battleId}`)
      .setLabel("Escapar")
      .setStyle(ButtonStyle.Danger),
  );
}
