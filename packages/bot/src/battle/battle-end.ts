import type { Message } from "discord.js";
import { type BattleChannel } from "./embed.js";
import { renderBattleEmbed } from "./render.js";
import {
  getBattleByMessage,
  labelsOf,
  listParticipants,
  setActiveParticipant,
  setBattleStatus,
} from "../db/battles.js";
import type { Battle, BattleParticipant } from "../db/schema.js";

/**
 * Checks whether the battle is over (one side wiped). If so, flips
 * battle.status to ENDED, clears the current turn pointer, locks the embed
 * (clears components), and posts the winner banner. Returns true when the
 * battle ended on this call.
 */
export async function maybeEndBattle(
  channel: BattleChannel,
  starter: Message,
  battle:  Battle,
): Promise<boolean> {
  if (battle.status !== "ACTIVE") return false;

  const participants = await listParticipants(battle.id);
  const activeA = participants.filter((p) => p.side === "A" && p.status === "ACTIVE");
  const activeB = participants.filter((p) => p.side === "B" && p.status === "ACTIVE");

  if (activeA.length > 0 && activeB.length > 0) return false;

  await setActiveParticipant(battle.id, null);
  await setBattleStatus(battle.id, "ENDED");

  const freshBattle = await getBattleByMessage(channel.id, starter.id);
  const freshParts  = await listParticipants(battle.id);
  if (freshBattle) {
    await starter.edit({
      embeds:     [renderBattleEmbed(freshBattle, freshParts)],
      components: [],
    });
  }

  const labels = labelsOf(battle);
  const banner =
    activeA.length > 0 && activeB.length === 0 ? `🏆 **${labels.a}** gana la batalla.` :
    activeB.length > 0 && activeA.length === 0 ? `🏆 **${labels.b}** gana la batalla.` :
                                                 `🤝 Empate — ningún lado queda en pie.`;
  await channel.send({ content: `${banner}\n_La batalla ha terminado._` });
  return true;
}

/** True when the battle's DB status is ENDED. */
export function isBattleEnded(battle: Battle | null | undefined): boolean {
  return battle?.status === "ENDED";
}

/** Returns which DB participants are still alive on each side. */
export function liveParticipantsBySide(participants: BattleParticipant[]): {
  a: BattleParticipant[];
  b: BattleParticipant[];
} {
  return {
    a: participants.filter((p) => p.side === "A" && p.status === "ACTIVE"),
    b: participants.filter((p) => p.side === "B" && p.status === "ACTIVE"),
  };
}
