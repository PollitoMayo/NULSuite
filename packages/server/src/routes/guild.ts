import type { FastifyInstance } from "fastify";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  botCommands,
  commandChannels,
  guildChannels,
  guildMembers,
  type ApiResponse,
  type CommandChannelsRequest,
  type CommandDescriptionRequest,
  type CommandChannelsDto,
  type GuildMemberDto,
} from "@nul/shared";
import { db } from "../db/client.js";

/** Datos del guild que el bot sincroniza en la base (miembros, canales,
 *  comandos) y la asignación de canal por comando. */
export default async function guildRoutes(app: FastifyInstance) {
  const auth = { onRequest: [app.authenticate] };

  app.get<{ Querystring: { guildId?: string } }>("/guild-members", auth, async (req, reply) => {
    const { guildId } = req.query;
    if (!guildId) return reply.code(400).send({ success: false, error: "guildId is required" });
    const data: GuildMemberDto[] = await db
      .select({
        discordId:   guildMembers.discordId,
        username:    guildMembers.username,
        displayName: guildMembers.displayName,
        avatarUrl:   guildMembers.avatarUrl,
      })
      .from(guildMembers)
      .where(eq(guildMembers.guildId, guildId))
      .orderBy(asc(sql`lower(${guildMembers.displayName})`));
    return reply.send({ success: true, data } satisfies ApiResponse<GuildMemberDto[]>);
  });

  app.get<{ Querystring: { guildId?: string } }>("/commands", auth, async (req, reply) => {
    const { guildId } = req.query;
    if (!guildId) return reply.code(400).send({ success: false, error: "guildId is required" });
    const [cmds, assigned, channels] = await Promise.all([
      db.select().from(botCommands).orderBy(asc(botCommands.name)),
      db.select().from(commandChannels).where(eq(commandChannels.guildId, guildId)),
      db
        .select({ id: guildChannels.id, name: guildChannels.name, categoryName: guildChannels.categoryName })
        .from(guildChannels)
        .where(eq(guildChannels.guildId, guildId))
        .orderBy(asc(guildChannels.position)),
    ]);
    const channelsOf = new Map<string, string[]>();
    for (const a of assigned) {
      if (!channelsOf.has(a.commandName)) channelsOf.set(a.commandName, []);
      channelsOf.get(a.commandName)!.push(a.channelId);
    }
    const data: CommandChannelsDto = {
      commands: cmds.map((c) => ({
        name:                c.name,
        description:         c.description,
        descriptionOverride: c.descriptionOverride,
        kind:                c.kind,
        channelIds:          channelsOf.get(c.name) ?? [],
      })),
      channels,
    };
    return reply.send({ success: true, data } satisfies ApiResponse<CommandChannelsDto>);
  });

  /** Descripción que el bot registrará en Discord en su próximo arranque.
   *  `null` (o igual a la del código) vuelve a la del código. */
  app.put<{ Params: { name: string } }>("/commands/:name/description", auth, async (req, reply) => {
    const { name } = req.params;
    const body = req.body as CommandDescriptionRequest;
    const raw = typeof body?.description === "string" ? body.description.trim() : null;

    const [cmd] = await db.select().from(botCommands).where(eq(botCommands.name, name)).limit(1);
    if (!cmd) return reply.code(404).send({ success: false, error: "Comando no encontrado" });
    if (cmd.kind !== "slash") {
      return reply.code(400).send({ success: false, error: "Esta función no es un comando de Discord; su descripción no se puede editar" });
    }

    if (raw !== null && (raw.length < 1 || raw.length > 100)) {
      return reply.code(400).send({ success: false, error: "La descripción debe tener entre 1 y 100 caracteres" });
    }
    const override = raw && raw !== cmd.description ? raw : null;
    await db
      .update(botCommands)
      .set({ descriptionOverride: override, updatedAt: sql`now()` })
      .where(eq(botCommands.name, name));
    return reply.send({ success: true, data: { descriptionOverride: override } });
  });

  /** Reemplaza los canales de un comando. Lista vacía = cualquier canal. */
  app.put<{ Params: { name: string } }>("/commands/:name/channels", auth, async (req, reply) => {
    const { name } = req.params;
    const body = req.body as CommandChannelsRequest;
    if (!body?.guildId || !Array.isArray(body.channelIds)) {
      return reply.code(400).send({ success: false, error: "guildId y channelIds son obligatorios" });
    }
    const ids = [...new Set(body.channelIds.filter((id): id is string => typeof id === "string" && !!id))];

    const [cmd] = await db.select().from(botCommands).where(eq(botCommands.name, name)).limit(1);
    if (!cmd) return reply.code(404).send({ success: false, error: "Comando no encontrado" });

    if (ids.length) {
      const found = await db
        .select({ id: guildChannels.id })
        .from(guildChannels)
        .where(and(eq(guildChannels.guildId, body.guildId), inArray(guildChannels.id, ids)));
      if (found.length !== ids.length) {
        return reply.code(400).send({ success: false, error: "Algún canal no pertenece al servidor" });
      }
    }

    await db.transaction(async (tx) => {
      await tx
        .delete(commandChannels)
        .where(and(eq(commandChannels.guildId, body.guildId), eq(commandChannels.commandName, name)));
      if (ids.length) {
        await tx
          .insert(commandChannels)
          .values(ids.map((channelId) => ({ guildId: body.guildId, commandName: name, channelId })));
      }
    });
    return reply.send({ success: true, data: { channelIds: ids } });
  });
}
