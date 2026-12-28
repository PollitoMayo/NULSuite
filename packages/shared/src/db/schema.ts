import {
  boolean,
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

// ──────────────────────────────────────────────────────────────────────────
// Economy (unbelievaboat-style): users with money, items, inventory, and
// configurable /chambear + /crimen commands. All rows scoped by guildId so the
// same bot can run in multiple Discord servers without data bleeding.
// ──────────────────────────────────────────────────────────────────────────

export const economyCommandKind = pgEnum("economy_command_kind", ["WORK", "CRIME"]);
export const economyOutcome     = pgEnum("economy_outcome",      ["SUCCESS", "FAIL"]);
export const transactionKind    = pgEnum("transaction_kind", [
  "WORK",
  "CRIME",
  "BUY",
  "USE",
  "REWARD",
]);

export type EconomyCommandKind = "WORK" | "CRIME";
export type EconomyOutcome     = "SUCCESS" | "FAIL";
export type TransactionKind    = "WORK" | "CRIME" | "BUY" | "USE" | "REWARD";

export const users = pgTable(
  "users",
  {
    id:        uuid("id").primaryKey().defaultRandom(),
    guildId:   text("guild_id").notNull(),
    discordId: text("discord_id").notNull(),
    username:  text("username").notNull(),
    money:     integer("money").notNull().default(0),
    active:    boolean("active").notNull().default(true),
    /** Puede usar comandos de moderación (p. ej. /recompensa). Se configura
     *  desde Ajustes en el panel de administración. */
    isAdmin:   boolean("is_admin").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    guildUserUnique: unique("users_guild_discord_unique").on(t.guildId, t.discordId),
  }),
);

export const items = pgTable(
  "items",
  {
    id:          uuid("id").primaryKey().defaultRandom(),
    guildId:     text("guild_id").notNull(),
    name:        text("name").notNull(),
    description: text("description").notNull().default(""),
    emoji:       text("emoji").notNull().default(""),
    price:       integer("price").notNull().default(0),
    createdAt:   timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:   timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    guildNameUnique: unique("items_guild_name_unique").on(t.guildId, t.name),
  }),
);

export const inventory = pgTable(
  "inventory",
  {
    id:       uuid("id").primaryKey().defaultRandom(),
    userId:   uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    itemId:   uuid("item_id").notNull().references(() => items.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull().default(1),
  },
  (t) => ({
    userItemUnique: unique("inventory_user_item_unique").on(t.userId, t.itemId),
  }),
);

export const economyCommands = pgTable(
  "economy_commands",
  {
    id:              uuid("id").primaryKey().defaultRandom(),
    guildId:         text("guild_id").notNull(),
    kind:            economyCommandKind("kind").notNull(),
    cooldownSeconds: integer("cooldown_seconds").notNull().default(3600),
    minPayout:       integer("min_payout").notNull().default(50),
    maxPayout:       integer("max_payout").notNull().default(200),
    /** 0-100. Only used for CRIME; WORK always succeeds. */
    successRate:     integer("success_rate").notNull().default(100),
    minFine:         integer("min_fine").notNull().default(0),
    maxFine:         integer("max_fine").notNull().default(0),
  },
  (t) => ({
    guildKindUnique: unique("economy_commands_guild_kind_unique").on(t.guildId, t.kind),
  }),
);

export const economyCommandTexts = pgTable(
  "economy_command_texts",
  {
    id:      uuid("id").primaryKey().defaultRandom(),
    guildId: text("guild_id").notNull(),
    kind:    economyCommandKind("kind").notNull(),
    outcome: economyOutcome("outcome").notNull().default("SUCCESS"),
    /** Supports `{user}` and `{amount}` placeholders, resolved at render time. */
    text:    text("text").notNull(),
  },
);

export const economyCooldowns = pgTable(
  "economy_cooldowns",
  {
    id:         uuid("id").primaryKey().defaultRandom(),
    userId:     uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind:       economyCommandKind("kind").notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userKindUnique: unique("economy_cooldowns_user_kind_unique").on(t.userId, t.kind),
  }),
);

/** One row per pending "remind me when my cooldown ends" request. Stored in
 *  the DB (not just setTimeout) so reminders survive a bot restart. */
export const economyReminders = pgTable(
  "economy_reminders",
  {
    id:        uuid("id").primaryKey().defaultRandom(),
    userId:    uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind:      economyCommandKind("kind").notNull(),
    discordId: text("discord_id").notNull(),
    guildId:   text("guild_id").notNull(),
    dueAt:     timestamp("due_at",     { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userKindUnique: unique("economy_reminders_user_kind_unique").on(t.userId, t.kind),
  }),
);

/** Unified activity log for a guild's economy: WORK/CRIME payouts, BUY/USE
 *  of items, and REWARD grants by an admin. `fromDiscordId` is set only for
 *  REWARD (the admin who granted it); null when the source is the system. */
export const economyTransactions = pgTable(
  "economy_transactions",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    guildId:        text("guild_id").notNull(),
    userId:         uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind:           transactionKind("kind").notNull(),
    moneyDelta:     integer("money_delta").notNull().default(0),
    itemId:         uuid("item_id").references(() => items.id, { onDelete: "set null" }),
    itemQuantity:   integer("item_quantity").notNull().default(0),
    /** For REWARD: the reward the grant came from (nullable if reward was deleted). */
    rewardId:       uuid("reward_id"),
    /** Discord id of the admin who granted (REWARD only); null for system-originated txs. */
    fromDiscordId:  text("from_discord_id"),
    fromUsername:   text("from_username"),
    /** Short human-readable label: reward name, item name, etc. Surfaced in the UI. */
    note:           text("note").notNull().default(""),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

/** Named reward bundles an admin can grant via /recompensa. Money goes
 *  straight onto the user; items in `rewardItems` are added to inventory. */
export const rewards = pgTable(
  "rewards",
  {
    id:          uuid("id").primaryKey().defaultRandom(),
    guildId:     text("guild_id").notNull(),
    name:        text("name").notNull(),
    description: text("description").notNull().default(""),
    money:       integer("money").notNull().default(0),
    createdAt:   timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:   timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    guildNameUnique: unique("rewards_guild_name_unique").on(t.guildId, t.name),
  }),
);

export const rewardItems = pgTable(
  "reward_items",
  {
    id:       uuid("id").primaryKey().defaultRandom(),
    rewardId: uuid("reward_id").notNull().references(() => rewards.id, { onDelete: "cascade" }),
    itemId:   uuid("item_id").notNull().references(() => items.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull().default(1),
  },
  (t) => ({
    rewardItemUnique: unique("reward_items_reward_item_unique").on(t.rewardId, t.itemId),
  }),
);

// ──────────────────────────────────────────────────────────────────────────
// /info command: configurable pool of messages (Discord markdown supported)
// that /info picks from at random. Scoped by guildId.
// ──────────────────────────────────────────────────────────────────────────

export const infoTexts = pgTable(
  "info_texts",
  {
    id:        uuid("id").primaryKey().defaultRandom(),
    guildId:   text("guild_id").notNull(),
    text:      text("text").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export type InfoText    = typeof infoTexts.$inferSelect;
export type NewInfoText = typeof infoTexts.$inferInsert;

export type User                 = typeof users.$inferSelect;
export type NewUser              = typeof users.$inferInsert;
export type Item                 = typeof items.$inferSelect;
export type NewItem              = typeof items.$inferInsert;
export type InventoryEntry       = typeof inventory.$inferSelect;
export type NewInventoryEntry    = typeof inventory.$inferInsert;
export type EconomyCommand       = typeof economyCommands.$inferSelect;
export type NewEconomyCommand    = typeof economyCommands.$inferInsert;
export type EconomyCommandText   = typeof economyCommandTexts.$inferSelect;
export type NewEconomyCommandText = typeof economyCommandTexts.$inferInsert;
export type EconomyCooldown      = typeof economyCooldowns.$inferSelect;
export type NewEconomyCooldown   = typeof economyCooldowns.$inferInsert;
export type EconomyReminder      = typeof economyReminders.$inferSelect;
export type NewEconomyReminder   = typeof economyReminders.$inferInsert;
export type EconomyTransaction     = typeof economyTransactions.$inferSelect;
export type NewEconomyTransaction  = typeof economyTransactions.$inferInsert;
export type Reward                 = typeof rewards.$inferSelect;
export type NewReward              = typeof rewards.$inferInsert;
export type RewardItem             = typeof rewardItems.$inferSelect;
export type NewRewardItem          = typeof rewardItems.$inferInsert;

// ──────── Comandos y canales ────────

/** Comandos slash que el bot tiene cargados. El bot reescribe esta tabla al
 *  arrancar; el panel la lee para listar los comandos configurables. */
export const botCommands = pgTable("bot_commands", {
  name:        text("name").primaryKey(),
  /** Descripción definida en el código. La reescribe el bot al arrancar. */
  description: text("description").notNull().default(""),
  /** Descripción editada desde el panel. Si existe, es la que el bot registra
   *  en Discord al arrancar. El bot nunca la toca. */
  descriptionOverride: text("description_override"),
  /** "slash": comando registrado en Discord. "message": función que el bot
   *  detecta en los mensajes del chat (p. ej. las tiradas de dados); no se
   *  registra en Discord y su descripción no se edita. */
  kind:        text("kind").notNull().default("slash"),
  updatedAt:   timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Canales de texto de cada guild donde está el bot. El bot los sincroniza al
 *  arrancar y cuando se crean, renombran o borran. */
export const guildChannels = pgTable("guild_channels", {
  id:           text("id").primaryKey(),
  guildId:      text("guild_id").notNull(),
  name:         text("name").notNull(),
  /** Nombre de la categoría que lo contiene, si tiene. */
  categoryName: text("category_name"),
  position:     integer("position").notNull().default(0),
  updatedAt:    timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Canales a los que está restringido un comando en un guild (una fila por
 *  canal). Sin filas = el comando funciona en cualquier canal. */
export const commandChannels = pgTable(
  "command_channels",
  {
    id:          uuid("id").primaryKey().defaultRandom(),
    guildId:     text("guild_id").notNull(),
    commandName: text("command_name").notNull(),
    channelId:   text("channel_id").notNull(),
    updatedAt:   timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    guildCommandChannelUnique: unique("command_channels_guild_command_channel_unique")
      .on(t.guildId, t.commandName, t.channelId),
  }),
);

export type BotCommand     = typeof botCommands.$inferSelect;
export type GuildChannel   = typeof guildChannels.$inferSelect;
export type CommandChannel = typeof commandChannels.$inferSelect;

/** Miembros humanos de cada guild donde está el bot. El bot los sincroniza al
 *  arrancar y cuando alguien entra, sale o cambia de nombre. */
export const guildMembers = pgTable(
  "guild_members",
  {
    id:          uuid("id").primaryKey().defaultRandom(),
    guildId:     text("guild_id").notNull(),
    discordId:   text("discord_id").notNull(),
    username:    text("username").notNull(),
    /** Apodo en el servidor, o nombre global, o username. */
    displayName: text("display_name").notNull(),
    avatarUrl:   text("avatar_url"),
    updatedAt:   timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    guildMemberUnique: unique("guild_members_guild_discord_unique").on(t.guildId, t.discordId),
  }),
);

export type GuildMember = typeof guildMembers.$inferSelect;
