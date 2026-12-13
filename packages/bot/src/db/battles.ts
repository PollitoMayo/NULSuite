import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "./client.js";
import {
  battles,
  battleParticipants,
  battleRounds,
  turnActions,
  EMPTY_FIELD_EFFECT,
  type Battle,
  type BattleParticipant,
  type BattleRound,
  type BattleSide,
  type FieldEffect,
  type ParticipantStatus,
  type Side,
  type StatModifiers,
  type TurnAction,
} from "./schema.js";

export type BattleStatus = "SETUP" | "ACTIVE" | "ENDED";
export type { ParticipantStatus };

/** Flat view of battle.sides for callers that just want the two labels. */
export function labelsOf(battle: Battle): { a: string; b: string } {
  const a = battle.sides.find((s) => s.side === "A")?.name ?? "Lado A";
  const b = battle.sides.find((s) => s.side === "B")?.name ?? "Lado B";
  return { a, b };
}

export async function createBattle(args: {
  guildId:          string | null;
  channelId:        string;
  starterMessageId: string;
  sides:            BattleSide[];
}): Promise<Battle> {
  const [row] = await db.insert(battles).values({
    guildId:          args.guildId,
    channelId:        args.channelId,
    starterMessageId: args.starterMessageId,
    sides:            args.sides,
  }).returning();
  return row;
}

export async function getBattleByMessage(
  channelId: string,
  starterMessageId: string,
): Promise<Battle | null> {
  const rows = await db
    .select()
    .from(battles)
    .where(and(eq(battles.channelId, channelId), eq(battles.starterMessageId, starterMessageId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function getBattleById(battleId: string): Promise<Battle | null> {
  const rows = await db
    .select()
    .from(battles)
    .where(eq(battles.id, battleId))
    .limit(1);
  return rows[0] ?? null;
}

export async function listParticipants(battleId: string): Promise<BattleParticipant[]> {
  return db
    .select()
    .from(battleParticipants)
    .where(eq(battleParticipants.battleId, battleId))
    .orderBy(battleParticipants.createdAt);
}

/** Looks up a participant by (battle, user, character) — the natural key of the row. */
export async function getParticipant(
  battleId:    string,
  userId:      string,
  characterId: string,
): Promise<BattleParticipant | null> {
  const rows = await db
    .select()
    .from(battleParticipants)
    .where(and(
      eq(battleParticipants.battleId,    battleId),
      eq(battleParticipants.userId,      userId),
      eq(battleParticipants.characterId, characterId),
    ))
    .limit(1);
  return rows[0] ?? null;
}

export async function addParticipant(args: {
  battleId:    string;
  userId:      string;
  characterId: string;
  displayName: string;
  side:        Side;
  hp:          number;
  maxHp:       number;
}): Promise<BattleParticipant> {
  const [row] = await db.insert(battleParticipants).values({
    battleId:    args.battleId,
    userId:      args.userId,
    characterId: args.characterId,
    displayName: args.displayName,
    side:        args.side,
    hp:          args.hp,
    maxHp:       args.maxHp,
  }).returning();
  return row;
}

export async function moveParticipantSide(
  participantId: string,
  side:          Side,
): Promise<void> {
  await db
    .update(battleParticipants)
    .set({ side })
    .where(eq(battleParticipants.id, participantId));
}

export async function removeParticipant(participantId: string): Promise<void> {
  await db.delete(battleParticipants).where(eq(battleParticipants.id, participantId));
}

export async function updateParticipantInitiative(
  participantId: string,
  initiative:    number,
): Promise<void> {
  await db
    .update(battleParticipants)
    .set({ initiative })
    .where(eq(battleParticipants.id, participantId));
}

/** Sets the battle's current-turn pointer to this participant (or clears with null). */
export async function setActiveParticipant(
  battleId:      string,
  participantId: string | null,
): Promise<void> {
  await db
    .update(battles)
    .set({ currentParticipantId: participantId })
    .where(eq(battles.id, battleId));
}

export async function getActiveParticipant(battle: Battle): Promise<BattleParticipant | null> {
  if (!battle.currentParticipantId) return null;
  const rows = await db
    .select()
    .from(battleParticipants)
    .where(eq(battleParticipants.id, battle.currentParticipantId))
    .limit(1);
  return rows[0] ?? null;
}

export async function setParticipantStatus(
  participantId: string,
  status:        ParticipantStatus,
): Promise<void> {
  await db
    .update(battleParticipants)
    .set({ status })
    .where(eq(battleParticipants.id, participantId));
}

/**
 * Writes a new HP value (clamped to [0, maxHp]) and, when it lands on 0 for an
 * ACTIVE participant, flips status to DEFEATED in the same statement.
 */
export async function updateParticipantHp(
  participantId: string,
  rawHp:         number,
): Promise<{ hp: number; defeated: boolean }> {
  const [row] = await db
    .select({ maxHp: battleParticipants.maxHp, status: battleParticipants.status })
    .from(battleParticipants)
    .where(eq(battleParticipants.id, participantId))
    .limit(1);
  if (!row) return { hp: 0, defeated: false };
  const hp = Math.max(0, Math.min(row.maxHp, Math.floor(rawHp)));
  const defeated = hp === 0 && row.status === "ACTIVE";
  await db
    .update(battleParticipants)
    .set({ hp, ...(defeated ? { status: "DEFEATED" as const } : {}) })
    .where(eq(battleParticipants.id, participantId));
  return { hp, defeated };
}

export async function updateParticipantConditions(
  participantId: string,
  conditions:    string[],
): Promise<void> {
  await db
    .update(battleParticipants)
    .set({ conditions })
    .where(eq(battleParticipants.id, participantId));
}

export async function updateParticipantStatModifiers(
  participantId: string,
  statModifiers: StatModifiers,
): Promise<void> {
  await db
    .update(battleParticipants)
    .set({ statModifiers })
    .where(eq(battleParticipants.id, participantId));
}

/** Appends a damage amount to the participant's recent-damages log. Used when
 *  an opponent's attack lands on them so the next time they act they can see
 *  what hit them since their last turn. */
export async function pushDamageReceived(
  participantId: string,
  amount:        number,
): Promise<void> {
  if (amount <= 0) return;
  const [row] = await db
    .select({ recentDamages: battleParticipants.recentDamages })
    .from(battleParticipants)
    .where(eq(battleParticipants.id, participantId))
    .limit(1);
  if (!row) return;
  await db
    .update(battleParticipants)
    .set({ recentDamages: [...row.recentDamages, amount] })
    .where(eq(battleParticipants.id, participantId));
}

/** Clears the recent-damages log — called at the end of the participant's
 *  own turn once they've acknowledged the hits by posting. */
export async function clearRecentDamages(participantId: string): Promise<void> {
  await db
    .update(battleParticipants)
    .set({ recentDamages: [] })
    .where(eq(battleParticipants.id, participantId));
}

export async function setBattleStatus(battleId: string, status: BattleStatus): Promise<void> {
  await db.update(battles).set({ status }).where(eq(battles.id, battleId));
}

export async function setBattleRound(battleId: string, round: number): Promise<void> {
  await db.update(battles).set({ round }).where(eq(battles.id, battleId));
}

export async function setBattleActiveEffect(
  battleId: string,
  effect:   FieldEffect,
): Promise<void> {
  await db.update(battles).set({ activeEffect: effect }).where(eq(battles.id, battleId));
}

export async function createBattleRound(
  battleId:     string,
  roundNumber:  number,
  activeEffect: FieldEffect = EMPTY_FIELD_EFFECT,
): Promise<BattleRound> {
  const [row] = await db
    .insert(battleRounds)
    .values({ battleId, roundNumber, activeEffect })
    .returning();
  return row;
}

export async function getCurrentBattleRound(battleId: string): Promise<BattleRound | null> {
  const rows = await db
    .select()
    .from(battleRounds)
    .where(eq(battleRounds.battleId, battleId))
    .orderBy(desc(battleRounds.roundNumber))
    .limit(1);
  return rows[0] ?? null;
}

export async function endCurrentBattleRound(battleId: string): Promise<void> {
  const current = await getCurrentBattleRound(battleId);
  if (!current || current.endedAt) return;
  await db
    .update(battleRounds)
    .set({ endedAt: sql`now()` })
    .where(eq(battleRounds.id, current.id));
}

// -------- Turn actions (pending attack/escape results awaiting player post) --------

export async function getPendingTurnAction(
  battleId:      string,
  roundNumber:   number,
  participantId: string,
): Promise<TurnAction | null> {
  const rows = await db
    .select()
    .from(turnActions)
    .where(and(
      eq(turnActions.battleId,      battleId),
      eq(turnActions.roundNumber,   roundNumber),
      eq(turnActions.participantId, participantId),
      eq(turnActions.status,        "PENDING"),
    ))
    .limit(1);
  return rows[0] ?? null;
}

export async function createTurnAction(args: {
  battleId:      string;
  roundNumber:   number;
  participantId: string;
  moveId:        string | null;
  hitRoll:       number | null;
  damageRoll:    number | null;
  ccRolls:       Record<string, number[]>;
}): Promise<TurnAction> {
  const [row] = await db.insert(turnActions).values({
    battleId:      args.battleId,
    roundNumber:   args.roundNumber,
    participantId: args.participantId,
    moveId:        args.moveId,
    hitRoll:       args.hitRoll,
    damageRoll:    args.damageRoll,
    ccRolls:       args.ccRolls,
  }).returning();
  return row;
}

/** Updates the move + rolls of an existing turn action after the player
 *  picks a move. Used by the two-step flow where Atacar locks in the
 *  condition rolls and the selector locks in the attack + application rolls.
 *  Passes the full merged ccRolls back so that per-application rolls
 *  (e.g. CONFUSED duration) persist and Post replays them deterministically. */
export async function updateTurnActionMove(
  id:         string,
  moveId:     string,
  hitRoll:    number | null,
  damageRoll: number | null,
  ccRolls:    Record<string, number[]>,
): Promise<void> {
  await db
    .update(turnActions)
    .set({ moveId, hitRoll, damageRoll, ccRolls })
    .where(eq(turnActions.id, id));
}

export async function getTurnActionById(id: string): Promise<TurnAction | null> {
  const rows = await db.select().from(turnActions).where(eq(turnActions.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function markTurnActionPosted(id: string, detailText: string): Promise<void> {
  await db
    .update(turnActions)
    .set({ status: "POSTED", postedAt: sql`now()`, detailText })
    .where(eq(turnActions.id, id));
}
