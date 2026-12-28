import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import {
  users,
  items,
  inventory,
  economyCommands,
  economyCommandTexts,
  economyCooldowns,
  economyTransactions,
  rewards,
  rewardItems,
  type EconomyCommandKind,
  type EconomyOutcome,
  type Item,
  type TransactionKind,
  type User,
} from "@nul/shared";
import { db } from "../db/client.js";

export type RunResult =
  | { outcome: "SUCCESS" | "FAIL"; amount: number; text: string; newBalance: number }
  | { outcome: "COOLDOWN"; remainingMs: number }
  | { outcome: "TOO_RICH"; balance: number };

/** Con más de este saldo, /chambear y /crimen dejan de estar disponibles. */
export const RICH_LIMIT = 10_000;

/** Sensible defaults when a guild hasn't configured the command yet. */
const DEFAULT_CONFIG: Record<EconomyCommandKind, {
  cooldownSeconds: number;
  minPayout:       number;
  maxPayout:       number;
  successRate:     number;
  minFine:         number;
  maxFine:         number;
}> = {
  WORK:  { cooldownSeconds: 3600, minPayout: 50,  maxPayout: 200, successRate: 100, minFine: 0,  maxFine: 0   },
  CRIME: { cooldownSeconds: 3600, minPayout: 100, maxPayout: 500, successRate: 60,  minFine: 50, maxFine: 300 },
};

const DEFAULT_TEXTS: Record<EconomyCommandKind, Record<EconomyOutcome, string[]>> = {
  WORK: {
    SUCCESS: [
      "{user} trabajó duro y ganó **{amount}** monedas.",
      "{user} hizo un buen turno y se llevó **{amount}** monedas.",
    ],
    FAIL: ["{user} no logró nada esta vez."],
  },
  CRIME: {
    SUCCESS: [
      "{user} dio un golpe perfecto y se embolsó **{amount}** monedas.",
      "{user} escapó con **{amount}** monedas sin dejar rastro.",
    ],
    FAIL: [
      "A {user} lo pillaron y tuvo que pagar **{amount}** monedas de multa.",
      "{user} metió la pata y perdió **{amount}** monedas.",
    ],
  },
};

function randInt(min: number, max: number): number {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function render(template: string, user: string, amount: number): string {
  return template.replaceAll("{user}", user).replaceAll("{amount}", String(amount));
}

export async function getOrCreateUser(
  guildId: string,
  discordId: string,
  username: string,
): Promise<User> {
  const [existing] = await db
    .select()
    .from(users)
    .where(and(eq(users.guildId, guildId), eq(users.discordId, discordId)))
    .limit(1);
  if (existing) {
    // Keep the username fresh in case the player changed it in Discord.
    if (existing.username !== username) {
      const [row] = await db
        .update(users)
        .set({ username, updatedAt: sql`now()` })
        .where(eq(users.id, existing.id))
        .returning();
      return row;
    }
    return existing;
  }
  const [row] = await db
    .insert(users)
    .values({ guildId, discordId, username })
    .returning();
  return row;
}

export async function runEconomyCommand(args: {
  guildId:   string;
  discordId: string;
  username:  string;
  kind:      EconomyCommandKind;
}): Promise<RunResult> {
  const user = await getOrCreateUser(args.guildId, args.discordId, args.username);
  if (!user.active) {
    return { outcome: "FAIL", amount: 0, text: "Tu cuenta está desactivada.", newBalance: user.money };
  }
  // Antes del cooldown: no se consume ni se registra nada.
  if (user.money > RICH_LIMIT) return { outcome: "TOO_RICH", balance: user.money };

  const [cfgRow] = await db
    .select()
    .from(economyCommands)
    .where(and(eq(economyCommands.guildId, args.guildId), eq(economyCommands.kind, args.kind)))
    .limit(1);
  const cfg = cfgRow ?? { ...DEFAULT_CONFIG[args.kind], guildId: args.guildId, kind: args.kind, id: "" };

  const [cd] = await db
    .select()
    .from(economyCooldowns)
    .where(and(eq(economyCooldowns.userId, user.id), eq(economyCooldowns.kind, args.kind)))
    .limit(1);
  if (cd) {
    const remainingMs = cd.lastUsedAt.getTime() + cfg.cooldownSeconds * 1000 - Date.now();
    if (remainingMs > 0) return { outcome: "COOLDOWN", remainingMs };
  }

  const isCrime = args.kind === "CRIME";
  const succeeded = !isCrime || Math.random() * 100 < cfg.successRate;
  const outcome: EconomyOutcome = succeeded ? "SUCCESS" : "FAIL";
  const amount = succeeded
    ? randInt(cfg.minPayout, cfg.maxPayout)
    : randInt(cfg.minFine,   cfg.maxFine);

  const customTexts = await db
    .select()
    .from(economyCommandTexts)
    .where(and(
      eq(economyCommandTexts.guildId, args.guildId),
      eq(economyCommandTexts.kind,    args.kind),
      eq(economyCommandTexts.outcome, outcome),
    ));
  const template = customTexts.length
    ? pick(customTexts).text
    : pick(DEFAULT_TEXTS[args.kind][outcome]);

  const delta = succeeded ? amount : -amount;
  const nextBalance = Math.max(0, user.money + delta);

  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(users)
      .set({ money: nextBalance, updatedAt: sql`now()` })
      .where(eq(users.id, user.id))
      .returning();

    if (cd) {
      await tx
        .update(economyCooldowns)
        .set({ lastUsedAt: sql`now()` })
        .where(eq(economyCooldowns.id, cd.id));
    } else {
      await tx.insert(economyCooldowns).values({ userId: user.id, kind: args.kind });
    }

    await tx.insert(economyTransactions).values({
      guildId:    args.guildId,
      userId:     user.id,
      kind:       args.kind,
      moneyDelta: delta,
      note:       outcome === "SUCCESS" ? "Éxito" : "Fracaso",
    });

    return row;
  });

  return {
    outcome,
    amount,
    text: render(template, args.username, amount),
    newBalance: updated.money,
  };
}

export async function listGuildItems(guildId: string): Promise<Item[]> {
  return db.select().from(items).where(eq(items.guildId, guildId)).orderBy(asc(items.name));
}

export async function getUserInventory(
  guildId:   string,
  discordId: string,
): Promise<Array<Item & { quantity: number }>> {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.guildId, guildId), eq(users.discordId, discordId)))
    .limit(1);
  if (!user) return [];
  const rows = await db
    .select({ item: items, quantity: inventory.quantity })
    .from(inventory)
    .innerJoin(items, eq(inventory.itemId, items.id))
    .where(eq(inventory.userId, user.id))
    .orderBy(asc(items.name));
  return rows.map((r) => ({ ...r.item, quantity: r.quantity }));
}

export type PurchaseResult =
  | { ok: true;  item: Item; newBalance: number; quantity: number; bought: number }
  | { ok: false; reason: "ITEM_NOT_FOUND" | "INSUFFICIENT_FUNDS"; need?: number; have?: number };

export async function buyItem(args: {
  guildId:   string;
  discordId: string;
  username:  string;
  itemId:    string;
  /** How many units to buy. Defaults to 1. */
  quantity?: number;
}): Promise<PurchaseResult> {
  const bought = Math.max(1, Math.floor(args.quantity ?? 1));

  const [item] = await db
    .select()
    .from(items)
    .where(and(eq(items.id, args.itemId), eq(items.guildId, args.guildId)))
    .limit(1);
  if (!item) return { ok: false, reason: "ITEM_NOT_FOUND" };

  const totalCost = item.price * bought;
  const user = await getOrCreateUser(args.guildId, args.discordId, args.username);
  if (user.money < totalCost) {
    return { ok: false, reason: "INSUFFICIENT_FUNDS", need: totalCost, have: user.money };
  }

  const { updated, quantity } = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(users)
      .set({ money: user.money - totalCost, updatedAt: sql`now()` })
      .where(eq(users.id, user.id))
      .returning();

    const [existing] = await tx
      .select()
      .from(inventory)
      .where(and(eq(inventory.userId, user.id), eq(inventory.itemId, item.id)))
      .limit(1);
    let quantity: number;
    if (existing) {
      const [row] = await tx
        .update(inventory)
        .set({ quantity: existing.quantity + bought })
        .where(eq(inventory.id, existing.id))
        .returning();
      quantity = row.quantity;
    } else {
      const [row] = await tx
        .insert(inventory)
        .values({ userId: user.id, itemId: item.id, quantity: bought })
        .returning();
      quantity = row.quantity;
    }

    await tx.insert(economyTransactions).values({
      guildId:      args.guildId,
      userId:       user.id,
      kind:         "BUY",
      moneyDelta:   -totalCost,
      itemId:       item.id,
      itemQuantity: bought,
      note:         item.name,
    });

    return { updated, quantity };
  });

  return { ok: true, item, newBalance: updated.money, quantity, bought };
}

export type UseResult =
  | { ok: true;  item: Item; remaining: number }
  | { ok: false; reason: "ITEM_NOT_FOUND" | "NOT_OWNED" };

export async function useItem(args: {
  guildId:   string;
  discordId: string;
  username:  string;
  itemId:    string;
}): Promise<UseResult> {
  const [item] = await db
    .select()
    .from(items)
    .where(and(eq(items.id, args.itemId), eq(items.guildId, args.guildId)))
    .limit(1);
  if (!item) return { ok: false, reason: "ITEM_NOT_FOUND" };

  const user = await getOrCreateUser(args.guildId, args.discordId, args.username);
  const [entry] = await db
    .select()
    .from(inventory)
    .where(and(eq(inventory.userId, user.id), eq(inventory.itemId, item.id)))
    .limit(1);
  if (!entry || entry.quantity <= 0) return { ok: false, reason: "NOT_OWNED" };

  const remaining = entry.quantity - 1;

  await db.transaction(async (tx) => {
    if (remaining <= 0) {
      await tx.delete(inventory).where(eq(inventory.id, entry.id));
    } else {
      await tx.update(inventory).set({ quantity: remaining }).where(eq(inventory.id, entry.id));
    }
    await tx.insert(economyTransactions).values({
      guildId:      args.guildId,
      userId:       user.id,
      kind:         "USE",
      itemId:       item.id,
      itemQuantity: 1,
      note:         item.name,
    });
  });

  return { ok: true, item, remaining };
}

/** Returns the epoch-ms timestamp at which the user's cooldown for `kind`
 *  ends, or `null` if the user is not currently on cooldown. */
export async function getCooldownDueAt(
  userId: string,
  kind:    EconomyCommandKind,
  guildId: string,
): Promise<number | null> {
  const [cd] = await db
    .select()
    .from(economyCooldowns)
    .where(and(eq(economyCooldowns.userId, userId), eq(economyCooldowns.kind, kind)))
    .limit(1);
  if (!cd) return null;

  const [cfgRow] = await db
    .select()
    .from(economyCommands)
    .where(and(eq(economyCommands.guildId, guildId), eq(economyCommands.kind, kind)))
    .limit(1);
  const cooldownSeconds = cfgRow?.cooldownSeconds ?? DEFAULT_CONFIG[kind].cooldownSeconds;

  const dueAt = cd.lastUsedAt.getTime() + cooldownSeconds * 1000;
  return dueAt > Date.now() ? dueAt : null;
}

/** ¿Puede este usuario usar comandos de moderación como /recompensa en este
 *  guild? Se configura desde Ajustes → Administradores en el panel. */
export async function isBotAdmin(guildId: string, discordId: string): Promise<boolean> {
  const [row] = await db
    .select({ isAdmin: users.isAdmin })
    .from(users)
    .where(and(eq(users.guildId, guildId), eq(users.discordId, discordId)))
    .limit(1);
  return row?.isAdmin ?? false;
}

/** 1-based rank of a user in the guild leaderboard. Returns null if the user
 *  is inactive or not present (e.g. brand-new row yet to be created). Ties on
 *  money are broken by username (asc) to match `getLeaderboardPage`. */
export async function getUserRank(
  guildId:   string,
  discordId: string,
): Promise<number | null> {
  const result = await db.execute<{ rank: number }>(sql`
    with ranked as (
      select
        discord_id,
        row_number() over (order by money desc, username asc) as rank
      from users
      where guild_id = ${guildId} and active = true
    )
    select rank::int as rank from ranked where discord_id = ${discordId}
  `);
  return result.rows[0]?.rank ?? null;
}

export async function getLeaderboardPage(
  guildId: string,
  offset:  number,
  limit:   number,
): Promise<{ rows: User[]; total: number }> {
  const whereClause = and(eq(users.guildId, guildId), eq(users.active, true));
  const [rows, [countRow]] = await Promise.all([
    db
      .select()
      .from(users)
      .where(whereClause)
      .orderBy(desc(users.money), asc(users.username))
      .limit(limit)
      .offset(offset),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(users)
      .where(whereClause),
  ]);
  return { rows, total: countRow?.n ?? 0 };
}

export type RewardWithItems = {
  id:          string;
  guildId:     string;
  name:        string;
  description: string;
  money:       number;
  items:       Array<{ id: string; itemId: string; quantity: number; item: Item }>;
  createdAt:   Date;
  updatedAt:   Date;
};

export async function listRewards(guildId: string): Promise<RewardWithItems[]> {
  const rewardRows = await db
    .select()
    .from(rewards)
    .where(eq(rewards.guildId, guildId))
    .orderBy(asc(rewards.name));
  if (!rewardRows.length) return [];

  const itemRows = await db
    .select({
      id:       rewardItems.id,
      rewardId: rewardItems.rewardId,
      itemId:   rewardItems.itemId,
      quantity: rewardItems.quantity,
      item:     items,
    })
    .from(rewardItems)
    .innerJoin(items, eq(rewardItems.itemId, items.id))
    .where(inArray(rewardItems.rewardId, rewardRows.map((r) => r.id)));

  const byReward = new Map<string, RewardWithItems["items"]>();
  for (const row of itemRows) {
    const bucket = byReward.get(row.rewardId) ?? [];
    bucket.push({ id: row.id, itemId: row.itemId, quantity: row.quantity, item: row.item });
    byReward.set(row.rewardId, bucket);
  }

  return rewardRows.map((r) => ({
    ...r,
    items: (byReward.get(r.id) ?? []).sort((a, b) => a.item.name.localeCompare(b.item.name)),
  }));
}

export type GrantDirectResult =
  | { ok: true;  user: User; newBalance: number; item: Item | null; itemQuantity: number; money: number }
  | { ok: false; reason: "ITEM_NOT_FOUND" | "NOTHING_TO_GRANT" };

/** Direct money/item grant from an admin to a user. Unlike `grantReward`, this
 *  doesn't reference a predefined `rewards` row — the transaction is logged as
 *  kind `REWARD` with `rewardId: null`. */
export async function grantDirect(args: {
  guildId:         string;
  targetDiscordId: string;
  targetUsername:  string;
  fromDiscordId:   string;
  fromUsername:    string;
  money?:          number;
  itemId?:         string;
  itemQuantity?:   number;
}): Promise<GrantDirectResult> {
  const money        = Math.max(0, Math.floor(args.money ?? 0));
  const itemQuantity = args.itemId ? Math.max(1, Math.floor(args.itemQuantity ?? 1)) : 0;
  if (money <= 0 && !args.itemId) return { ok: false, reason: "NOTHING_TO_GRANT" };

  let item: Item | null = null;
  if (args.itemId) {
    const [row] = await db
      .select()
      .from(items)
      .where(and(eq(items.id, args.itemId), eq(items.guildId, args.guildId)))
      .limit(1);
    if (!row) return { ok: false, reason: "ITEM_NOT_FOUND" };
    item = row;
  }

  const user = await getOrCreateUser(args.guildId, args.targetDiscordId, args.targetUsername);

  const newBalance = await db.transaction(async (tx) => {
    let balance = user.money;
    if (money > 0) {
      const [updated] = await tx
        .update(users)
        .set({ money: user.money + money, updatedAt: sql`now()` })
        .where(eq(users.id, user.id))
        .returning();
      balance = updated.money;
      await tx.insert(economyTransactions).values({
        guildId:       args.guildId,
        userId:        user.id,
        kind:          "REWARD",
        moneyDelta:    money,
        fromDiscordId: args.fromDiscordId,
        fromUsername:  args.fromUsername,
        note:          "Dinero",
      });
    }

    if (item) {
      const [existing] = await tx
        .select()
        .from(inventory)
        .where(and(eq(inventory.userId, user.id), eq(inventory.itemId, item.id)))
        .limit(1);
      if (existing) {
        await tx
          .update(inventory)
          .set({ quantity: existing.quantity + itemQuantity })
          .where(eq(inventory.id, existing.id));
      } else {
        await tx.insert(inventory).values({
          userId:   user.id,
          itemId:   item.id,
          quantity: itemQuantity,
        });
      }
      await tx.insert(economyTransactions).values({
        guildId:       args.guildId,
        userId:        user.id,
        kind:          "REWARD",
        itemId:        item.id,
        itemQuantity,
        fromDiscordId: args.fromDiscordId,
        fromUsername:  args.fromUsername,
        note:          item.name,
      });
    }

    return balance;
  });

  return { ok: true, user, newBalance, item, itemQuantity, money };
}

export type GrantRewardResult =
  | { ok: true;  reward: RewardWithItems; user: User; newBalance: number }
  | { ok: false; reason: "REWARD_NOT_FOUND" };

export async function grantReward(args: {
  guildId:        string;
  rewardId:       string;
  targetDiscordId: string;
  targetUsername:  string;
  fromDiscordId:   string;
  fromUsername:    string;
}): Promise<GrantRewardResult> {
  const all = await listRewards(args.guildId);
  const reward = all.find((r) => r.id === args.rewardId);
  if (!reward) return { ok: false, reason: "REWARD_NOT_FOUND" };

  const user = await getOrCreateUser(args.guildId, args.targetDiscordId, args.targetUsername);

  const newBalance = await db.transaction(async (tx) => {
    let balance = user.money;
    if (reward.money > 0) {
      const [updated] = await tx
        .update(users)
        .set({ money: user.money + reward.money, updatedAt: sql`now()` })
        .where(eq(users.id, user.id))
        .returning();
      balance = updated.money;
    }

    for (const entry of reward.items) {
      const [existing] = await tx
        .select()
        .from(inventory)
        .where(and(eq(inventory.userId, user.id), eq(inventory.itemId, entry.itemId)))
        .limit(1);
      if (existing) {
        await tx
          .update(inventory)
          .set({ quantity: existing.quantity + entry.quantity })
          .where(eq(inventory.id, existing.id));
      } else {
        await tx.insert(inventory).values({
          userId:   user.id,
          itemId:   entry.itemId,
          quantity: entry.quantity,
        });
      }
    }

    if (reward.money > 0) {
      await tx.insert(economyTransactions).values({
        guildId:       args.guildId,
        userId:        user.id,
        kind:          "REWARD",
        moneyDelta:    reward.money,
        rewardId:      reward.id,
        fromDiscordId: args.fromDiscordId,
        fromUsername:  args.fromUsername,
        note:          reward.name,
      });
    }
    for (const entry of reward.items) {
      await tx.insert(economyTransactions).values({
        guildId:       args.guildId,
        userId:        user.id,
        kind:          "REWARD",
        itemId:        entry.itemId,
        itemQuantity:  entry.quantity,
        rewardId:      reward.id,
        fromDiscordId: args.fromDiscordId,
        fromUsername:  args.fromUsername,
        note:          `${reward.name} · ${entry.item.name}`,
      });
    }

    return balance;
  });

  return { ok: true, reward, user, newBalance };
}

export type HistoryEntry = {
  id:            string;
  kind:          TransactionKind;
  moneyDelta:    number;
  itemId:        string | null;
  itemQuantity:  number;
  rewardId:      string | null;
  fromDiscordId: string | null;
  fromUsername:  string | null;
  note:          string;
  createdAt:     Date;
  item:          Item | null;
};

/** Fecha de la transacción más reciente del usuario, o null si no tiene. */
export async function getLastTransactionAt(userId: string): Promise<Date | null> {
  const [row] = await db
    .select({ createdAt: economyTransactions.createdAt })
    .from(economyTransactions)
    .where(eq(economyTransactions.userId, userId))
    .orderBy(desc(economyTransactions.createdAt))
    .limit(1);
  return row?.createdAt ?? null;
}

export async function getUserHistory(args: {
  guildId:   string;
  discordId: string;
  limit:     number;
  offset:    number;
}): Promise<{ rows: HistoryEntry[]; total: number }> {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.guildId, args.guildId), eq(users.discordId, args.discordId)))
    .limit(1);
  if (!user) return { rows: [], total: 0 };
  return getUserHistoryById({ userId: user.id, limit: args.limit, offset: args.offset });
}

export async function getUserHistoryById(args: {
  userId: string;
  limit:  number;
  offset: number;
}): Promise<{ rows: HistoryEntry[]; total: number }> {
  const whereClause = eq(economyTransactions.userId, args.userId);
  const [rows, [countRow]] = await Promise.all([
    db
      .select({
        id:            economyTransactions.id,
        kind:          economyTransactions.kind,
        moneyDelta:    economyTransactions.moneyDelta,
        itemId:        economyTransactions.itemId,
        itemQuantity:  economyTransactions.itemQuantity,
        rewardId:      economyTransactions.rewardId,
        fromDiscordId: economyTransactions.fromDiscordId,
        fromUsername:  economyTransactions.fromUsername,
        note:          economyTransactions.note,
        createdAt:     economyTransactions.createdAt,
        item:          items,
      })
      .from(economyTransactions)
      .leftJoin(items, eq(economyTransactions.itemId, items.id))
      .where(whereClause)
      .orderBy(desc(economyTransactions.createdAt))
      .limit(args.limit)
      .offset(args.offset),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(economyTransactions)
      .where(whereClause),
  ]);
  return { rows, total: countRow?.n ?? 0 };
}

export function formatCooldown(remainingMs: number): string {
  const totalSec = Math.ceil(remainingMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  if (s || !parts.length) parts.push(`${s}s`);
  return parts.join(" ");
}
