import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import {
  TURN_ATTACK_BUTTON_PREFIX,
  TURN_ESCAPE_BUTTON_PREFIX,
} from "./constants.js";
import { T } from "../texts.js";

export function buildTurnActionRow(battleId: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${TURN_ATTACK_BUTTON_PREFIX}${battleId}`)
      .setLabel(T.battle.attack.attackButtonLabel)
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`${TURN_ESCAPE_BUTTON_PREFIX}${battleId}`)
      .setLabel(T.battle.attack.escapeButtonLabel)
      .setStyle(ButtonStyle.Danger),
  );
}
