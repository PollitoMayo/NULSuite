import type { FastifyInstance } from "fastify";
import { and, asc, eq, sql } from "drizzle-orm";
import {
  users,
  items,
  inventory,
  economyCommands,
  economyCommandTexts,
  infoTexts,
  type ApiResponse,
  type EconomyCommandBundleDto,
  type EconomyCommandConfigRequest,
  type EconomyCommandKind,
  type EconomyCommandTextRequest,
  type EconomyOutcome,
  type EconomyUserCreateRequest,
  type EconomyUserUpdateRequest,
  type InfoTextRequest,
  type InventoryMutationRequest,
  type ItemDto,
  type ItemRequest,
} from "@nul/shared";
import { db } from "../db/client.js";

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
    const [row] = await db
      .insert(users)
      .values({
        guildId:   body.guildId,
        discordId: body.discordId,
        username:  body.username,
        money:     body.money ?? 0,
      })
      .returning();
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
