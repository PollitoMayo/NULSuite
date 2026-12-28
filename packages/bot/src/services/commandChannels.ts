import { and, eq, notInArray } from "drizzle-orm";
import {
  ChannelType,
  ContainerBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  type Client,
  type Guild,
} from "discord.js";
import { botCommands, commandChannels, guildChannels } from "@nul/shared";
import { db } from "../db/client.js";
import { T } from "../texts.js";
import { COLOR_ERROR } from "../theme.js";
import type { ExtendedClient } from "../types/ExtendedClient.js";

/** Tipos de canal donde se pueden usar comandos slash y que tiene sentido
 *  ofrecer en el panel. Los hilos cuentan como su canal padre. */
const COMMAND_CHANNEL_TYPES = new Set<ChannelType>([
  ChannelType.GuildText,
  ChannelType.GuildAnnouncement,
  ChannelType.GuildForum,
]);

/** Funciones que el bot detecta en los mensajes del chat, sin comando. Se
 *  listan en el panel junto a los comandos para poder asignarles canales. */
export const DICE_FEATURE     = "dados";
export const FAREWELL_FEATURE = "despedida";
export const KICK_FEATURE     = "expulsion";
export const BAN_FEATURE      = "baneo";
/** kind "message": se detecta en el chat; sus canales limitan dónde funciona
 *  (sin canales = en todos). kind "announce": el bot publica algo por su
 *  cuenta; sus canales son dónde lo publica (sin canales = desactivado). */
const MESSAGE_FEATURES = [
  { name: DICE_FEATURE,     description: "Tira dados o calcula escribiendo en el chat, sin comando", kind: "message" },
  { name: FAREWELL_FEATURE, description: "Avisa cuando alguien se va del servidor",                  kind: "announce" },
  { name: KICK_FEATURE,     description: "Avisa cuando alguien es expulsado del servidor",           kind: "announce" },
  { name: BAN_FEATURE,      description: "Avisa cuando alguien es baneado del servidor",             kind: "announce" },
];

/** Escribe en `bot_commands` los comandos slash cargados (y las funciones de
 *  chat) y borra los que ya no existen, para que el panel liste exactamente
 *  lo que el bot ofrece. */
export async function syncBotCommands(client: ExtendedClient): Promise<void> {
  const rows = [
    ...[...client.topLevelCommands.values()].map((c) => ({
      name:        c.data.name,
      description: c.data.description ?? "",
      kind:        "slash",
    })),
    ...MESSAGE_FEATURES,
  ];
  await db.transaction(async (tx) => {
    for (const row of rows) {
      await tx
        .insert(botCommands)
        .values(row)
        .onConflictDoUpdate({ target: botCommands.name, set: { description: row.description, kind: row.kind, updatedAt: new Date() } });
    }
    const names = rows.map((r) => r.name);
    await (names.length
      ? tx.delete(botCommands).where(notInArray(botCommands.name, names))
      : tx.delete(botCommands));
  });
  console.log(`[Commands] Synced ${rows.length} command(s) and chat feature(s) to DB.`);
}

/** Reescribe los canales de un guild en `guild_channels` a partir del caché
 *  del bot. */
export async function syncGuildChannels(guild: Guild): Promise<void> {
  const rows = guild.channels.cache
    .filter((ch) => COMMAND_CHANNEL_TYPES.has(ch.type))
    .map((ch) => ({
      id:           ch.id,
      guildId:      guild.id,
      name:         ch.name,
      categoryName: ch.parent?.name ?? null,
      position:     "rawPosition" in ch ? ch.rawPosition : 0,
    }));
  await db.transaction(async (tx) => {
    for (const row of rows) {
      await tx
        .insert(guildChannels)
        .values(row)
        .onConflictDoUpdate({
          target: guildChannels.id,
          set: { name: row.name, categoryName: row.categoryName, position: row.position, updatedAt: new Date() },
        });
    }
    const ids = rows.map((r) => r.id);
    await tx.delete(guildChannels).where(
      ids.length
        ? and(eq(guildChannels.guildId, guild.id), notInArray(guildChannels.id, ids))
        : eq(guildChannels.guildId, guild.id),
    );
  });
}

export async function syncAllGuildChannels(client: Client): Promise<void> {
  for (const guild of client.guilds.cache.values()) {
    await syncGuildChannels(guild).catch((err) =>
      console.error(`[Channels] Sync failed for ${guild.id}:`, err),
    );
  }
  console.log(`[Channels] Synced channels for ${client.guilds.cache.size} guild(s).`);
}

const pending = new Map<string, NodeJS.Timeout>();

/** Re-sincroniza un guild unos segundos después de un cambio de canales, para
 *  agrupar ráfagas (p. ej. mover varios canales de categoría a la vez). */
export function scheduleGuildChannelSync(guild: Guild): void {
  clearTimeout(pending.get(guild.id));
  pending.set(guild.id, setTimeout(() => {
    pending.delete(guild.id);
    syncGuildChannels(guild).catch((err) =>
      console.error(`[Channels] Sync failed for ${guild.id}:`, err),
    );
  }, 3000));
}

/** Canales a los que está restringido un comando en un guild. Vacío = el
 *  comando funciona en cualquiera. */
export async function getCommandChannels(guildId: string, commandName: string): Promise<string[]> {
  const rows = await db
    .select({ channelId: commandChannels.channelId })
    .from(commandChannels)
    .where(and(eq(commandChannels.guildId, guildId), eq(commandChannels.commandName, commandName)));
  return rows.map((r) => r.channelId);
}

/** Aviso de "Acción denegada" (barra de error): título fijo, `body` con los
 *  canales permitidos y, si se da, un pie bajo otro divisor. Lo usan los
 *  comandos slash y la detección de dados. */
export function buildWrongChannelContainer(body: string, footer?: string): ContainerBuilder {
  const divider = () =>
    new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
  const container = new ContainerBuilder()
    .setAccentColor(COLOR_ERROR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(T.commands.wrongChannelTitle))
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(body));
  if (footer) {
    container
      .addSeparatorComponents(divider())
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(footer));
  }
  return container;
}
