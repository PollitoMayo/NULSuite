import type { Interaction } from "discord.js";
import {
  INIT_MODAL_ID,
  TURN_ATTACK_BUTTON_PREFIX,
  TURN_ESCAPE_BUTTON_PREFIX,
  TURN_MOVE_SELECT_PREFIX,
  TURN_POST_BUTTON_PREFIX,
  TURN_INFO_BUTTON_PREFIX,
} from "./constants.js";
import {
  INIT_SIDE_BUTTON_PREFIX,
  INIT_CHAR_SELECT_PREFIX,
  INIT_START_BUTTON_ID,
  handleInitSideButton,
  handleInitCharSelect,
  handleInitStartButton,
  handleInitModalSubmit,
} from "./init-components.js";
import {
  handleTurnAttackButton,
  handleTurnEscapeButton,
  handleTurnPostButton,
} from "./turn-components.js";
import { handleTurnMoveSelect, handleTurnInfoButton } from "./turn-attack.js";

/**
 * Returns true when the interaction was a battle-related button/select/modal
 * and was dispatched here. Caller should stop further dispatch in that case.
 */
export async function dispatchBattleInteraction(interaction: Interaction): Promise<boolean> {
  if (interaction.isButton()) {
    const id = interaction.customId;
    if (id.startsWith(INIT_SIDE_BUTTON_PREFIX)) {
      await handleInitSideButton(interaction);
      return true;
    }
    if (id === INIT_START_BUTTON_ID) {
      await handleInitStartButton(interaction);
      return true;
    }
    if (id.startsWith(TURN_ATTACK_BUTTON_PREFIX)) {
      await handleTurnAttackButton(interaction);
      return true;
    }
    if (id.startsWith(TURN_ESCAPE_BUTTON_PREFIX)) {
      await handleTurnEscapeButton(interaction);
      return true;
    }
    if (id.startsWith(TURN_POST_BUTTON_PREFIX)) {
      await handleTurnPostButton(interaction);
      return true;
    }
    if (id.startsWith(TURN_INFO_BUTTON_PREFIX)) {
      await handleTurnInfoButton(interaction);
      return true;
    }
    return false;
  }

  if (interaction.isStringSelectMenu()) {
    const id = interaction.customId;
    if (id.startsWith(INIT_CHAR_SELECT_PREFIX)) {
      await handleInitCharSelect(interaction);
      return true;
    }
    if (id.startsWith(TURN_MOVE_SELECT_PREFIX)) {
      await handleTurnMoveSelect(interaction);
      return true;
    }
    return false;
  }

  if (interaction.isModalSubmit()) {
    if (interaction.customId === INIT_MODAL_ID) {
      await handleInitModalSubmit(interaction);
      return true;
    }
    return false;
  }

  return false;
}
