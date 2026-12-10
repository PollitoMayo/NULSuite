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

export const contextMenuCommand: ContextMenuCommand = {
  data: new ContextMenuCommandBuilder()
    .setName("Finalizar batalla")
    .setType(ApplicationCommandType.Message),

  async execute(interaction: MessageContextMenuCommandInteraction) {
    const channel = interaction.channel;
    if (!isBattleChannel(channel)) {
      await interaction.reply({
        content: "Solo se puede finalizar una batalla desde un canal de texto o hilo.",
        flags:   MessageFlags.Ephemeral,
      });
      return;
    }

    const target = interaction.targetMessage;
    const battle = await getBattleByMessage(channel.id, target.id);
    if (!battle) {
      await interaction.reply({
        content: "Ese mensaje no corresponde a una batalla registrada.",
        flags:   MessageFlags.Ephemeral,
      });
      return;
    }
    if (battle.status === "ENDED") {
      await interaction.reply({
        content: "La batalla ya estaba finalizada.",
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
      content: `🛑 Batalla **${labels.a}** vs **${labels.b}** finalizada manualmente por <@${interaction.user.id}>.`,
    });

    await interaction.reply({
      content: "Batalla finalizada.",
      flags:   MessageFlags.Ephemeral,
    });
  },
};
