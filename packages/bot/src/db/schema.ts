import {
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

export const battleStatus      = pgEnum("battle_status",      ["SETUP", "ACTIVE", "ENDED"]);
export const participantSide   = pgEnum("participant_side",   ["A", "B"]);
export const participantStatus = pgEnum("participant_status", ["ACTIVE", "ESCAPED", "DEFEATED", "DEAD"]);
export const turnActionStatus  = pgEnum("turn_action_status", ["PENDING", "POSTED"]);

/** JSON-shaped values stored inside jsonb columns. */
export type Side = "A" | "B";

export type BattleSide = {
  side: Side;
  name: string;
};

export type FieldEffect = {
  weather: string | null;
  terrain: string | null;
};

export type StatModifiers = {
  atk:   number;
  def:   number;
  spAtk: number;
  spDef: number;
  spd:   number;
};

export type ParticipantStatus = "ACTIVE" | "ESCAPED" | "DEFEATED" | "DEAD";
export type TurnActionStatus  = "PENDING" | "POSTED";

export const EMPTY_FIELD_EFFECT:  FieldEffect   = { weather: null, terrain: null };
export const EMPTY_STAT_MODIFIERS: StatModifiers = { atk: 0, def: 0, spAtk: 0, spDef: 0, spd: 0 };

export const battles = pgTable(
  "battles",
  {
    id:                   uuid("id").primaryKey().defaultRandom(),
    guildId:              text("guild_id"),
    channelId:            text("channel_id").notNull(),
    starterMessageId:     text("starter_message_id").notNull(),
    sides:                jsonb("sides").$type<BattleSide[]>().notNull(),
    round:                integer("round").notNull().default(0),
    status:               battleStatus("status").notNull().default("SETUP"),
    activeEffect:         jsonb("active_effect").$type<FieldEffect>().notNull().default(EMPTY_FIELD_EFFECT),
    currentParticipantId: uuid("current_participant_id"),
    createdAt:            timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    starterMessageUnique: unique("battles_channel_starter_unique").on(t.channelId, t.starterMessageId),
  }),
);

export const battleParticipants = pgTable(
  "battle_participants",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    battleId:       uuid("battle_id")
                      .notNull()
                      .references(() => battles.id, { onDelete: "cascade" }),
    userId:         text("user_id").notNull(),
    characterId:    text("character_id").notNull(),
    displayName:    text("display_name").notNull(),
    side:           participantSide("side").notNull(),
    hp:             integer("hp").notNull(),
    maxHp:          integer("max_hp").notNull(),
    statModifiers:  jsonb("stat_modifiers").$type<StatModifiers>().notNull().default(EMPTY_STAT_MODIFIERS),
    conditions:     jsonb("conditions").$type<string[]>().notNull().default([]),
    recentDamages:  jsonb("recent_damages").$type<number[]>().notNull().default([]),
    initiative:     integer("initiative"),
    status:         participantStatus("status").notNull().default("ACTIVE"),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userCharUnique: unique("battle_participants_user_char_unique").on(t.battleId, t.userId, t.characterId),
  }),
);

export const turnActions = pgTable(
  "turn_actions",
  {
    id:            uuid("id").primaryKey().defaultRandom(),
    battleId:      uuid("battle_id")
                     .notNull()
                     .references(() => battles.id, { onDelete: "cascade" }),
    roundNumber:   integer("round_number").notNull(),
    participantId: uuid("participant_id")
                     .notNull()
                     .references(() => battleParticipants.id, { onDelete: "cascade" }),
    status:        turnActionStatus("status").notNull().default("PENDING"),
    moveId:        text("move_id"),
    hitRoll:       integer("hit_roll"),
    damageRoll:    integer("damage_roll"),
    ccRolls:       jsonb("cc_rolls").$type<Record<string, number[]>>().notNull().default({}),
    /** Full narrative snapshot built at Post time. Rendered on demand by the
     *  "Información" button so the channel keeps only the brief summary. */
    detailText:    text("detail_text"),
    createdAt:     timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    postedAt:      timestamp("posted_at",  { withTimezone: true }),
  },
);

export const battleRounds = pgTable(
  "battle_rounds",
  {
    id:           uuid("id").primaryKey().defaultRandom(),
    battleId:     uuid("battle_id")
                    .notNull()
                    .references(() => battles.id, { onDelete: "cascade" }),
    roundNumber:  integer("round_number").notNull(),
    activeEffect: jsonb("active_effect").$type<FieldEffect>().notNull().default(EMPTY_FIELD_EFFECT),
    startedAt:    timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt:      timestamp("ended_at",   { withTimezone: true }),
  },
  (t) => ({
    battleRoundUnique: unique("battle_rounds_battle_round_unique").on(t.battleId, t.roundNumber),
  }),
);

export type Battle            = typeof battles.$inferSelect;
export type NewBattle         = typeof battles.$inferInsert;
export type BattleParticipant = typeof battleParticipants.$inferSelect;
export type NewBattleParticipant = typeof battleParticipants.$inferInsert;
export type BattleRound       = typeof battleRounds.$inferSelect;
export type NewBattleRound    = typeof battleRounds.$inferInsert;
export type TurnAction        = typeof turnActions.$inferSelect;
export type NewTurnAction     = typeof turnActions.$inferInsert;
