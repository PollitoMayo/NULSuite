import type { FastifyInstance } from "fastify";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import {
  users,
  guildMembers,
  items,
  inventory,
  economyCommands,
  economyCommandTexts,
  economyTransactions,
  infoTexts,
  rewards,
  rewardItems,
  type ApiResponse,
  type EconomyAdminsRequest,
  type EconomyCommandBundleDto,
  type EconomyCommandConfigRequest,
  type EconomyCommandKind,
  type EconomyCommandTextRequest,
  type EconomyOutcome,
  type EconomyTransactionDto,
  type EconomyUserCreateRequest,
  type EconomyUserUpdateRequest,
  type InfoTextRequest,
  type InventoryMutationRequest,
  type ItemDto,
  type ItemRequest,
  type RewardDto,
  type RewardRequest,
} from "@nul/shared";
import { db } from "../db/client.js";

function itemToDto(it: {
  id:          string;
  guildId:     string;
  name:        string;
  description: string;
  emoji:       string;
  price:       number;
  createdAt:   Date;
  updatedAt:   Date;
}): ItemDto {
  return {
    id:          it.id,
    guildId:     it.guildId,
    name:        it.name,
    description: it.description,
    emoji:       it.emoji,
    price:       it.price,
    createdAt:   it.createdAt.toISOString(),
    updatedAt:   it.updatedAt.toISOString(),
  };
}

/** Defaults inserted the first time an admin opens the config page for a kind. */
const DEFAULT_CONFIG: Record<EconomyCommandKind, EconomyCommandConfigRequest> = {
  WORK:  { cooldownSeconds: 3600, minPayout: 50,  maxPayout: 200, successRate: 100, minFine: 0,  maxFine: 0   },
  CRIME: { cooldownSeconds: 3600, minPayout: 100, maxPayout: 500, successRate: 60,  minFine: 50, maxFine: 300 },
};

function parseKind(raw: string): EconomyCommandKind | null {
  return raw === "WORK" || raw === "CRIME" ? raw : null;
}

export default async function economyRoutes(app: FastifyInstance) {
  const auth = { onRequest: [app.authenticate] };

  // ──────── USERS ────────

  app.get<{ Querystring: { guildId?: string } }>("/economy/users", auth, async (req, reply) => {
    const { guildId } = req.query;
    if (!guildId) return reply.code(400).send({ success: false, error: "guildId is required" });
    const rows = await db.select().from(users).where(eq(users.guildId, guildId)).orderBy(asc(users.username));
    return reply.send({ success: true, data: rows } satisfies ApiResponse<typeof rows>);
  });

  app.post("/economy/users", auth, async (req, reply) => {
    const body = req.body as EconomyUserCreateRequest;
    if (!body.guildId || !body.discordId || !body.username) {
      return reply.code(400).send({ success: false, error: "guildId, discordId y username son obligatorios" });
    }
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.guildId, body.guildId), eq(users.discordId, body.discordId)))
      .limit(1);
    if (existing.length) return reply.code(409).send({ success: false, error: "Ya existe un usuario con ese Discord ID en el servidor" });

    // Inventario inicial: suma cantidades repetidas y descarta las no positivas.
    const qtyByItem = new Map<string, number>();
    for (const it of Array.isArray(body.items) ? body.items : []) {
      const qty = Math.floor(Number(it?.quantity));
      if (typeof it?.itemId !== "string" || !it.itemId || !(qty > 0)) continue;
      qtyByItem.set(it.itemId, (qtyByItem.get(it.itemId) ?? 0) + qty);
    }
    if (qtyByItem.size) {
      const found = await db
        .select({ id: items.id })
        .from(items)
        .where(and(eq(items.guildId, body.guildId), inArray(items.id, [...qtyByItem.keys()])));
      if (found.length !== qtyByItem.size) {
        return reply.code(400).send({ success: false, error: "Algún item del inventario no existe en este servidor" });
      }
    }

    const row = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({
          guildId:   body.guildId,
          discordId: body.discordId,
          username:  body.username,
          money:     Math.max(0, Math.floor(body.money ?? 0)),
        })
        .returning();
      if (qtyByItem.size) {
        await tx.insert(inventory).values(
          [...qtyByItem].map(([itemId, quantity]) => ({ userId: created.id, itemId, quantity })),
        );
      }
      return created;
    });
    return reply.code(201).send({ success: true, data: row } satisfies ApiResponse<typeof row>);
  });

  app.patch<{ Params: { id: string } }>("/economy/users/:id", auth, async (req, reply) => {
    const { id } = req.params;
    const body = req.body as EconomyUserUpdateRequest;

    const [current] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!current) return reply.code(404).send({ success: false, error: "Usuario no encontrado" });

    const patch: Record<string, unknown> = { updatedAt: sql`now()` };
    if (typeof body.username === "string") patch.username = body.username;
    if (typeof body.active   === "boolean") patch.active   = body.active;
    if (typeof body.moneyDelta === "number" && body.moneyDelta !== 0) {
      const next = current.money + body.moneyDelta;
      patch.money = Math.max(0, next);
    }

    const [row] = await db.update(users).set(patch).where(eq(users.id, id)).returning();
    return reply.send({ success: true, data: row } satisfies ApiResponse<typeof row>);
  });

  app.delete<{ Params: { id: string } }>("/economy/users/:id", auth, async (req, reply) => {
    const { id } = req.params;
    const result = await db.delete(users).where(eq(users.id, id)).returning({ id: users.id });
    if (!result.length) return reply.code(404).send({ success: false, error: "Usuario no encontrado" });
    return reply.send({ success: true } satisfies ApiResponse<void>);
  });

  // ──────── ADMINS ────────

  /** Reemplaza la lista de admins del bot en un guild por Discord ID. Si un
   *  miembro aún no tiene fila en `users`, se crea con los datos que el bot
   *  sincronizó en `guild_members`. El resto deja de ser admin. */
  app.put("/economy/admins", auth, async (req, reply) => {
    const body = req.body as EconomyAdminsRequest;
    if (!body.guildId || !Array.isArray(body.discordIds)) {
      return reply.code(400).send({ success: false, error: "guildId y discordIds son obligatorios" });
    }
    const ids = body.discordIds.filter((id): id is string => typeof id === "string" && !!id);
    const known = ids.length
      ? await db
          .select({ discordId: guildMembers.discordId, username: guildMembers.username })
          .from(guildMembers)
          .where(and(eq(guildMembers.guildId, body.guildId), inArray(guildMembers.discordId, ids)))
      : [];
    const usernameOf = new Map(known.map((m) => [m.discordId, m.username]));

    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ isAdmin: false, updatedAt: sql`now()` })
        .where(and(eq(users.guildId, body.guildId), eq(users.isAdmin, true)));
      for (const discordId of ids) {
        await tx
          .insert(users)
          .values({ guildId: body.guildId, discordId, username: usernameOf.get(discordId) ?? discordId, isAdmin: true })
          .onConflictDoUpdate({
            target: [users.guildId, users.discordId],
            set:    { isAdmin: true, updatedAt: sql`now()` },
          });
      }
    });
    const rows = await db.select().from(users).where(eq(users.guildId, body.guildId)).orderBy(asc(users.username));
    return reply.send({ success: true, data: rows } satisfies ApiResponse<typeof rows>);
  });

  // ──────── ITEMS ────────

  app.get<{ Querystring: { guildId?: string } }>("/economy/items", auth, async (req, reply) => {
    const { guildId } = req.query;
    if (!guildId) return reply.code(400).send({ success: false, error: "guildId is required" });
    const rows = await db.select().from(items).where(eq(items.guildId, guildId)).orderBy(asc(items.name));
    return reply.send({ success: true, data: rows } satisfies ApiResponse<typeof rows>);
  });

  app.post("/economy/items", auth, async (req, reply) => {
    const body = req.body as ItemRequest;
    if (!body.guildId || !body.name) {
      return reply.code(400).send({ success: false, error: "guildId y name son obligatorios" });
    }
    const [row] = await db
      .insert(items)
      .values({
        guildId:     body.guildId,
        name:        body.name,
        description: body.description,
        emoji:       body.emoji,
        price:       body.price,
      })
      .returning();
    return reply.code(201).send({ success: true, data: row } satisfies ApiResponse<typeof row>);
  });

  app.put<{ Params: { id: string } }>("/economy/items/:id", auth, async (req, reply) => {
    const { id } = req.params;
    const body = req.body as ItemRequest;
    const [row] = await db
      .update(items)
      .set({
        name:        body.name,
        description: body.description,
        emoji:       body.emoji,
        price:       body.price,
        updatedAt:   sql`now()`,
      })
      .where(eq(items.id, id))
      .returning();
    if (!row) return reply.code(404).send({ success: false, error: "Item no encontrado" });
    return reply.send({ success: true, data: row } satisfies ApiResponse<typeof row>);
  });

  app.delete<{ Params: { id: string } }>("/economy/items/:id", auth, async (req, reply) => {
    const { id } = req.params;
    const result = await db.delete(items).where(eq(items.id, id)).returning({ id: items.id });
    if (!result.length) return reply.code(404).send({ success: false, error: "Item no encontrado" });
    return reply.send({ success: true } satisfies ApiResponse<void>);
  });

  // ──────── INVENTORY ────────

  app.get<{ Params: { id: string } }>("/economy/users/:id/inventory", auth, async (req, reply) => {
    const { id } = req.params;
    const rows = await db
      .select({
        id:       inventory.id,
        userId:   inventory.userId,
        itemId:   inventory.itemId,
        quantity: inventory.quantity,
        item:     items,
      })
      .from(inventory)
      .innerJoin(items, eq(inventory.itemId, items.id))
      .where(eq(inventory.userId, id));
    return reply.send({ success: true, data: rows } satisfies ApiResponse<typeof rows>);
  });

  app.post<{ Params: { id: string } }>("/economy/users/:id/inventory", auth, async (req, reply) => {
    const { id } = req.params;
    const body = req.body as InventoryMutationRequest;
    if (!body.itemId || !body.delta) return reply.code(400).send({ success: false, error: "itemId y delta requeridos" });

    const [existing] = await db
      .select()
      .from(inventory)
      .where(and(eq(inventory.userId, id), eq(inventory.itemId, body.itemId)))
      .limit(1);

    if (!existing) {
      if (body.delta <= 0) return reply.code(400).send({ success: false, error: "No se puede restar de un item que el usuario no posee" });
      const [row] = await db.insert(inventory).values({ userId: id, itemId: body.itemId, quantity: body.delta }).returning();
      return reply.code(201).send({ success: true, data: row } satisfies ApiResponse<typeof row>);
    }

    const nextQty = existing.quantity + body.delta;
    if (nextQty <= 0) {
      await db.delete(inventory).where(eq(inventory.id, existing.id));
      return reply.send({ success: true } satisfies ApiResponse<void>);
    }
    const [row] = await db
      .update(inventory)
      .set({ quantity: nextQty })
      .where(eq(inventory.id, existing.id))
      .returning();
    return reply.send({ success: true, data: row } satisfies ApiResponse<typeof row>);
  });

  // ──────── COMMANDS (config + texts) ────────

  async function ensureConfig(guildId: string, kind: EconomyCommandKind) {
    const [existing] = await db
      .select()
      .from(economyCommands)
      .where(and(eq(economyCommands.guildId, guildId), eq(economyCommands.kind, kind)))
      .limit(1);
    if (existing) return existing;
    const [row] = await db
      .insert(economyCommands)
      .values({ guildId, kind, ...DEFAULT_CONFIG[kind] })
      .returning();
    return row;
  }

  app.get<{ Params: { kind: string }; Querystring: { guildId?: string } }>(
    "/economy/commands/:kind",
    auth,
    async (req, reply) => {
      const kind = parseKind(req.params.kind);
      if (!kind) return reply.code(400).send({ success: false, error: "kind debe ser WORK o CRIME" });
      const { guildId } = req.query;
      if (!guildId) return reply.code(400).send({ success: false, error: "guildId is required" });

      const config = await ensureConfig(guildId, kind);
      const texts  = await db
        .select()
        .from(economyCommandTexts)
        .where(and(eq(economyCommandTexts.guildId, guildId), eq(economyCommandTexts.kind, kind)))
        .orderBy(asc(economyCommandTexts.text));

      const bundle: EconomyCommandBundleDto = {
        config,
        successTexts: texts.filter((t) => t.outcome === "SUCCESS"),
        failTexts:    texts.filter((t) => t.outcome === "FAIL"),
      };
      return reply.send({ success: true, data: bundle } satisfies ApiResponse<EconomyCommandBundleDto>);
    },
  );

  app.put<{ Params: { kind: string }; Querystring: { guildId?: string } }>(
    "/economy/commands/:kind",
    auth,
    async (req, reply) => {
      const kind = parseKind(req.params.kind);
      if (!kind) return reply.code(400).send({ success: false, error: "kind debe ser WORK o CRIME" });
      const { guildId } = req.query;
      if (!guildId) return reply.code(400).send({ success: false, error: "guildId is required" });
      const body = req.body as EconomyCommandConfigRequest;

      await ensureConfig(guildId, kind);
      const [row] = await db
        .update(economyCommands)
        .set({
          cooldownSeconds: body.cooldownSeconds,
          minPayout:       body.minPayout,
          maxPayout:       body.maxPayout,
          successRate:     body.successRate,
          minFine:         body.minFine,
          maxFine:         body.maxFine,
        })
        .where(and(eq(economyCommands.guildId, guildId), eq(economyCommands.kind, kind)))
        .returning();
      return reply.send({ success: true, data: row } satisfies ApiResponse<typeof row>);
    },
  );

  app.post<{ Params: { kind: string } }>(
    "/economy/commands/:kind/texts",
    auth,
    async (req, reply) => {
      const kind = parseKind(req.params.kind);
      if (!kind) return reply.code(400).send({ success: false, error: "kind debe ser WORK o CRIME" });
      const body = req.body as EconomyCommandTextRequest;
      if (!body.guildId || !body.text) return reply.code(400).send({ success: false, error: "guildId y text son obligatorios" });

      const outcome: EconomyOutcome = body.outcome === "FAIL" ? "FAIL" : "SUCCESS";
      const [row] = await db
        .insert(economyCommandTexts)
        .values({ guildId: body.guildId, kind, outcome, text: body.text })
        .returning();
      return reply.code(201).send({ success: true, data: row } satisfies ApiResponse<typeof row>);
    },
  );

  app.delete<{ Params: { kind: string; id: string } }>(
    "/economy/commands/:kind/texts/:id",
    auth,
    async (req, reply) => {
      const kind = parseKind(req.params.kind);
      if (!kind) return reply.code(400).send({ success: false, error: "kind debe ser WORK o CRIME" });
      const result = await db
        .delete(economyCommandTexts)
        .where(and(eq(economyCommandTexts.id, req.params.id), eq(economyCommandTexts.kind, kind)))
        .returning({ id: economyCommandTexts.id });
      if (!result.length) return reply.code(404).send({ success: false, error: "Texto no encontrado" });
      return reply.send({ success: true } satisfies ApiResponse<void>);
    },
  );

  // ──────── REWARDS ────────

  async function loadRewardDto(guildId: string, rewardId: string): Promise<RewardDto | null> {
    const [reward] = await db
      .select()
      .from(rewards)
      .where(and(eq(rewards.guildId, guildId), eq(rewards.id, rewardId)))
      .limit(1);
    if (!reward) return null;
    const itemRows = await db
      .select({
        id:       rewardItems.id,
        itemId:   rewardItems.itemId,
        quantity: rewardItems.quantity,
        item:     items,
      })
      .from(rewardItems)
      .innerJoin(items, eq(rewardItems.itemId, items.id))
      .where(eq(rewardItems.rewardId, reward.id));
    return {
      id:          reward.id,
      guildId:     reward.guildId,
      name:        reward.name,
      description: reward.description,
      money:       reward.money,
      items:       itemRows
        .sort((a, b) => a.item.name.localeCompare(b.item.name))
        .map((r) => ({ id: r.id, itemId: r.itemId, quantity: r.quantity, item: itemToDto(r.item) })),
      createdAt:   reward.createdAt.toISOString(),
      updatedAt:   reward.updatedAt.toISOString(),
    };
  }

  async function loadRewardsDto(guildId: string): Promise<RewardDto[]> {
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
    const byReward = new Map<string, RewardDto["items"]>();
    for (const row of itemRows) {
      const bucket = byReward.get(row.rewardId) ?? [];
      bucket.push({ id: row.id, itemId: row.itemId, quantity: row.quantity, item: itemToDto(row.item) });
      byReward.set(row.rewardId, bucket);
    }
    return rewardRows.map((r) => ({
      id:          r.id,
      guildId:     r.guildId,
      name:        r.name,
      description: r.description,
      money:       r.money,
      items:       (byReward.get(r.id) ?? []).sort((a, b) => a.item!.name.localeCompare(b.item!.name)),
      createdAt:   r.createdAt.toISOString(),
      updatedAt:   r.updatedAt.toISOString(),
    }) satisfies RewardDto);
  }

  app.get<{ Querystring: { guildId?: string } }>("/economy/rewards", auth, async (req, reply) => {
    const { guildId } = req.query;
    if (!guildId) return reply.code(400).send({ success: false, error: "guildId is required" });
    const data = await loadRewardsDto(guildId);
    return reply.send({ success: true, data } satisfies ApiResponse<RewardDto[]>);
  });

  app.post("/economy/rewards", auth, async (req, reply) => {
    const body = req.body as RewardRequest;
    if (!body.guildId || !body.name?.trim()) {
      return reply.code(400).send({ success: false, error: "guildId y name son obligatorios" });
    }
    const [reward] = await db
      .insert(rewards)
      .values({
        guildId:     body.guildId,
        name:        body.name.trim(),
        description: body.description ?? "",
        money:       Math.max(0, body.money ?? 0),
      })
      .returning();
    for (const entry of body.items ?? []) {
      if (!entry.itemId || entry.quantity <= 0) continue;
      await db.insert(rewardItems).values({
        rewardId: reward.id,
        itemId:   entry.itemId,
        quantity: entry.quantity,
      });
    }
    const data = await loadRewardDto(body.guildId, reward.id);
    return reply.code(201).send({ success: true, data } satisfies ApiResponse<RewardDto | null>);
  });

  app.put<{ Params: { id: string } }>("/economy/rewards/:id", auth, async (req, reply) => {
    const { id } = req.params;
    const body = req.body as RewardRequest;
    const [current] = await db.select().from(rewards).where(eq(rewards.id, id)).limit(1);
    if (!current) return reply.code(404).send({ success: false, error: "Recompensa no encontrada" });

    await db
      .update(rewards)
      .set({
        name:        body.name?.trim() ?? current.name,
        description: body.description ?? current.description,
        money:       Math.max(0, body.money ?? current.money),
        updatedAt:   sql`now()`,
      })
      .where(eq(rewards.id, id));

    await db.delete(rewardItems).where(eq(rewardItems.rewardId, id));
    for (const entry of body.items ?? []) {
      if (!entry.itemId || entry.quantity <= 0) continue;
      await db.insert(rewardItems).values({
        rewardId: id,
        itemId:   entry.itemId,
        quantity: entry.quantity,
      });
    }
    const data = await loadRewardDto(current.guildId, id);
    return reply.send({ success: true, data } satisfies ApiResponse<RewardDto | null>);
  });

  app.delete<{ Params: { id: string } }>("/economy/rewards/:id", auth, async (req, reply) => {
    const result = await db.delete(rewards).where(eq(rewards.id, req.params.id)).returning({ id: rewards.id });
    if (!result.length) return reply.code(404).send({ success: false, error: "Recompensa no encontrada" });
    return reply.send({ success: true } satisfies ApiResponse<void>);
  });

  // ──────── HISTORY (admin-only view) ────────

  app.get<{
    Params:      { id: string };
    Querystring: { limit?: string; offset?: string };
  }>("/economy/users/:id/history", auth, async (req, reply) => {
    const { id } = req.params;
    const limit  = Math.min(200, Math.max(1, parseInt(req.query.limit  ?? "50", 10)));
    const offset = Math.max(0, parseInt(req.query.offset ?? "0",  10));

    const [rows, [countRow]] = await Promise.all([
      db
        .select({
          id:            economyTransactions.id,
          guildId:       economyTransactions.guildId,
          userId:        economyTransactions.userId,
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
        .where(eq(economyTransactions.userId, id))
        .orderBy(desc(economyTransactions.createdAt))
        .limit(limit)
        .offset(offset),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(economyTransactions)
        .where(eq(economyTransactions.userId, id)),
    ]);

    const data: EconomyTransactionDto[] = rows.map((r) => ({
      id:            r.id,
      guildId:       r.guildId,
      userId:        r.userId,
      kind:          r.kind,
      moneyDelta:    r.moneyDelta,
      itemId:        r.itemId,
      itemQuantity:  r.itemQuantity,
      rewardId:      r.rewardId,
      fromDiscordId: r.fromDiscordId,
      fromUsername:  r.fromUsername,
      note:          r.note,
      createdAt:     r.createdAt.toISOString(),
      item:          r.item ? itemToDto(r.item) : undefined,
    }));

    return reply.send({
      success: true,
      data: { rows: data, total: countRow?.n ?? 0, limit, offset },
    });
  });

  // ──────── INFO TEXTS (/info pool) ────────

  app.get<{ Querystring: { guildId?: string } }>("/info/texts", auth, async (req, reply) => {
    const { guildId } = req.query;
    if (!guildId) return reply.code(400).send({ success: false, error: "guildId is required" });
    const rows = await db
      .select()
      .from(infoTexts)
      .where(eq(infoTexts.guildId, guildId))
      .orderBy(asc(infoTexts.createdAt));
    return reply.send({ success: true, data: rows } satisfies ApiResponse<typeof rows>);
  });

  app.post("/info/texts", auth, async (req, reply) => {
    const body = req.body as InfoTextRequest;
    if (!body.guildId || !body.text || !body.text.trim()) {
      return reply.code(400).send({ success: false, error: "guildId y text son obligatorios" });
    }
    const [row] = await db
      .insert(infoTexts)
      .values({ guildId: body.guildId, text: body.text })
      .returning();
    return reply.code(201).send({ success: true, data: row } satisfies ApiResponse<typeof row>);
  });

  app.put<{ Params: { id: string } }>("/info/texts/:id", auth, async (req, reply) => {
    const body = req.body as { text?: string };
    if (!body.text || !body.text.trim()) {
      return reply.code(400).send({ success: false, error: "text es obligatorio" });
    }
    const [row] = await db
      .update(infoTexts)
      .set({ text: body.text })
      .where(eq(infoTexts.id, req.params.id))
      .returning();
    if (!row) return reply.code(404).send({ success: false, error: "Texto no encontrado" });
    return reply.send({ success: true, data: row } satisfies ApiResponse<typeof row>);
  });

  app.delete<{ Params: { id: string } }>("/info/texts/:id", auth, async (req, reply) => {
    const result = await db
      .delete(infoTexts)
      .where(eq(infoTexts.id, req.params.id))
      .returning({ id: infoTexts.id });
    if (!result.length) return reply.code(404).send({ success: false, error: "Texto no encontrado" });
    return reply.send({ success: true } satisfies ApiResponse<void>);
  });
}
