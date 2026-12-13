import {
  ApplicationCommandType,
  ContextMenuCommandBuilder,
  MessageContextMenuCommandInteraction,
  MessageFlags,
} from "discord.js";
import type { ContextMenuCommand } from "../types/Command.js";
import { isBattleChannel } from "../battle/embed.js";
import { renderBattleEmbed } from "../battle/render.js";
import {
  getBattleByMessage,
  labelsOf,
  listParticipants,
  setActiveParticipant,
  setBattleStatus,
} from "../db/battles.js";
import { T } from "../texts.js";

export const contextMenuCommand: ContextMenuCommand = {
  data: new ContextMenuCommandBuilder()
    .setName(T.commands.battleEnd.name)
    .setType(ApplicationCommandType.Message),

  async execute(interaction: MessageContextMenuCommandInteraction) {
    const channel = interaction.channel;
    if (!isBattleChannel(channel)) {
      await interaction.reply({
        content: T.battle.end.channelOnlyForEnd,
        flags:   MessageFlags.Ephemeral,
      });
      return;
    }

    const target = interaction.targetMessage;
    const battle = await getBattleByMessage(channel.id, target.id);
    if (!battle) {
      await interaction.reply({
        content: T.battle.end.messageNotABattle,
        flags:   MessageFlags.Ephemeral,
      });
      return;
    }
    if (battle.status === "ENDED") {
      await interaction.reply({
        content: T.battle.end.alreadyFinished,
        flags:   MessageFlags.Ephemeral,
      });
      return;
    }

    await setActiveParticipant(battle.id, null);
    await setBattleStatus(battle.id, "ENDED");

    const freshParts = await listParticipants(battle.id);
    await target.edit({
      embeds:     [renderBattleEmbed({ ...battle, status: "ENDED", currentParticipantId: null }, freshParts)],
      components: [],
    }).catch(() => null);

    const labels = labelsOf(battle);
    await channel.send({
      content: T.battle.end.manuallyFinished(labels.a, labels.b, interaction.user.id),
    });

    await interaction.reply({
      content: T.battle.end.finished,
      flags:   MessageFlags.Ephemeral,
    });
  },
};
