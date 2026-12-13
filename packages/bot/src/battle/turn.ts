import { ACTIVE_MARKER } from "./constants.js";
import { type BattleChannel } from "./embed.js";
import { renderBattleEmbed } from "./render.js";
import { buildTurnActionRow } from "./turn-buttons.js";
import { T } from "../texts.js";
import {
  createBattleRound,
  getBattleById,
  listParticipants,
  setActiveParticipant,
  setBattleRound,
} from "../db/battles.js";
import type { Battle, BattleParticipant } from "../db/schema.js";

export type ActiveContext = {
  battle:       Battle;
  active:       BattleParticipant;
  participants: BattleParticipant[];
};

/**
 * Loads a battle by id + the participant pointed to by
 * battles.current_participant_id. Returns null when the battle isn't ACTIVE,
 * doesn't exist, or has no current turn set.
 */
export async function activeContext(battleId: string): Promise<ActiveContext | null> {
  const battle = await getBattleById(battleId);
  if (!battle || battle.status !== "ACTIVE" || !battle.currentParticipantId) return null;
  const participants = await listParticipants(battle.id);
  const active = participants.find((p) => p.id === battle.currentParticipantId);
  if (!active) return null;
  return { battle, active, participants };
}

/**
 * Advances the turn pointer to the next ACTIVE participant in initiative
 * order. Wrap-around bumps battle.round and inserts a new battle_rounds row.
 * Re-renders the embed from DB and posts the turn announcement with the
 * [Atacar, Escapar] action row.
 */
export async function advanceTurn(
  channel:  BattleChannel,
  battleId: string,
): Promise<void> {
  const battle = await getBattleById(battleId);
  if (!battle || battle.status !== "ACTIVE") return;

  const participants = await listParticipants(battle.id);
  const withInit = participants.filter((p) => p.initiative !== null);
  if (withInit.length === 0) return;

  const sorted = [...withInit].sort((a, b) => (b.initiative ?? 0) - (a.initiative ?? 0));
  const total  = sorted.length;
  const currentIdx = sorted.findIndex((p) => p.id === battle.currentParticipantId);
  if (currentIdx < 0) return;

  let nextIdx = -1;
  let wrapped = false;
  for (let i = 1; i <= total; i++) {
    const candidate = (currentIdx + i) % total;
    if (sorted[candidate].status === "ACTIVE") {
      nextIdx = candidate;
      wrapped = candidate <= currentIdx;
      break;
    }
  }
  if (nextIdx < 0) return;

  const next = sorted[nextIdx];
  await setActiveParticipant(battle.id, next.id);

  let roundForHeader = battle.round;
  if (wrapped) {
    roundForHeader = battle.round + 1;
    await setBattleRound(battle.id, roundForHeader);
    await createBattleRound(battle.id, roundForHeader);
  }

  const freshBattle = await getBattleById(battle.id);
  const freshParts  = await listParticipants(battle.id);
  if (freshBattle) {
    const starter = await channel.messages.fetch(freshBattle.starterMessageId).catch(() => null);
    if (starter) {
      await starter.edit({ embeds: [renderBattleEmbed(freshBattle, freshParts)] });
    }
  }

  const header = wrapped
    ? T.battle.flow.turnHeaderWithRound(roundForHeader, next.userId, next.displayName, ACTIVE_MARKER)
    : T.battle.flow.turnHeader(next.userId, next.displayName, ACTIVE_MARKER);
  await channel.send({ content: header, components: [buildTurnActionRow(battle.id)] });
}
