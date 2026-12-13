import { ButtonInteraction, MessageFlags } from "discord.js";
import { TURN_ESCAPE_BUTTON_PREFIX } from "./constants.js";
import { isBattleChannel } from "./embed.js";
import { renderBattleEmbed } from "./render.js";
import { activeContext, advanceTurn } from "./turn.js";
import { maybeEndBattle } from "./battle-end.js";
import {
  getBattleById,
  listParticipants,
  setParticipantStatus,
} from "../db/battles.js";
import { T } from "../texts.js";

export { handleTurnAttackButton, handleTurnPostButton } from "./turn-attack.js";

export async function handleTurnEscapeButton(interaction: ButtonInteraction): Promise<void> {
  const channel = interaction.channel;
  if (!isBattleChannel(channel)) {
    await interaction.reply({ content: T.battle.errors.invalidChannel, flags: MessageFlags.Ephemeral });
    return;
  }
  const battleId = interaction.customId.slice(TURN_ESCAPE_BUTTON_PREFIX.length);
  const ctx = await activeContext(battleId);
  if (!ctx) {
    await interaction.reply({ content: T.battle.errors.battleInactive, flags: MessageFlags.Ephemeral });
    return;
  }
  if (ctx.active.userId !== interaction.user.id) {
    await interaction.reply({
      content: T.battle.errors.notYourTurnNamed(ctx.active.displayName),
      flags:   MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferUpdate();

  await setParticipantStatus(ctx.active.id, "ESCAPED");

  const freshBattle = await getBattleById(ctx.battle.id);
  const freshParts  = await listParticipants(ctx.battle.id);
  if (freshBattle) {
    const starter = await channel.messages.fetch(freshBattle.starterMessageId).catch(() => null);
    if (starter) {
      await starter.edit({ embeds: [renderBattleEmbed(freshBattle, freshParts)] });
    }
  }

  await channel.send({
    content: T.battle.flow.escaped(ctx.active.userId, ctx.active.displayName),
  });

  const latest = await getBattleById(ctx.battle.id);
  if (latest) {
    const starter = await channel.messages.fetch(latest.starterMessageId).catch(() => null);
    if (starter) {
      const ended = await maybeEndBattle(channel, starter, latest);
      if (!ended) await advanceTurn(channel, ctx.battle.id);
    }
  }
}
