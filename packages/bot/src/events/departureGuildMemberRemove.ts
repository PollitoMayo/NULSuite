import {
  AuditLogEvent,
  ContainerBuilder,
  Events,
  MessageFlags,
  PermissionFlagsBits,
  TextDisplayBuilder,
  type Guild,
  type GuildMember,
  type PartialGuildMember,
} from "discord.js";
import { BAN_FEATURE, FAREWELL_FEATURE, KICK_FEATURE, getCommandChannels } from "../services/commandChannels.js";
import { T } from "../texts.js";
import { COLOR_SECONDARY } from "../theme.js";

type Departure = "leave" | "kick" | "ban";

const FEATURE: Record<Departure, string> = {
  leave: FAREWELL_FEATURE,
  kick:  KICK_FEATURE,
  ban:   BAN_FEATURE,
};
const TEXT: Record<Departure, (name: string) => string> = {
  leave: T.events.farewell,
  kick:  T.events.kick,
  ban:   T.events.ban,
};

/** Cuánto esperar antes de leer el registro de auditoría: la entrada del
 *  kick/ban puede llegar un poco después que el evento del gateway. */
const AUDIT_LOG_DELAY_MS = 1500;
/** Una entrada del registro más vieja que esto no corresponde a esta salida. */
const AUDIT_LOG_WINDOW_MS = 15_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Busca en el registro de auditoría un kick/ban reciente contra `userId`. */
async function findAuditEntry(guild: Guild, userId: string, type: AuditLogEvent.MemberKick | AuditLogEvent.MemberBanAdd) {
  const logs = await guild.fetchAuditLogs({ type, limit: 5 });
  return logs.entries.find(
    (e) => e.targetId === userId && Date.now() - e.createdTimestamp < AUDIT_LOG_WINDOW_MS,
  );
}

let warnedNoAuditLog = false;

/** Distingue si el miembro se fue solo, lo expulsaron o lo banearon. Sin
 *  permiso de "Ver registro de auditoría" no se puede saber de un kick, y
 *  cuenta como salida normal. */
async function classifyDeparture(guild: Guild, userId: string): Promise<Departure> {
  const me = guild.members.me;
  const canAudit = me?.permissions.has(PermissionFlagsBits.ViewAuditLog) ?? false;
  const canBans  = me?.permissions.has(PermissionFlagsBits.BanMembers) ?? false;
  if (!canAudit && !canBans) {
    if (!warnedNoAuditLog) {
      warnedNoAuditLog = true;
      console.warn("[Departure] Sin permisos 'Ver registro de auditoría' ni 'Banear miembros': kicks y bans se anuncian como salidas.");
    }
    return "leave";
  }

  await sleep(AUDIT_LOG_DELAY_MS);

  if (canAudit) {
    const [ban, kick] = await Promise.all([
      findAuditEntry(guild, userId, AuditLogEvent.MemberBanAdd),
      findAuditEntry(guild, userId, AuditLogEvent.MemberKick),
    ]);
    if (ban) return "ban";
    if (kick) return "kick";
  }
  if (canBans) {
    // Respaldo para bans si el registro no está disponible o aún no aparece.
    const banned = await guild.bans.fetch({ user: userId, force: true }).then(() => true, () => false);
    if (banned) return "ban";
  }
  return "leave";
}

/** Eventos "despedida", "expulsion" y "baneo": anuncian en los canales
 *  asignados desde el panel (B.E.L.L → Eventos) que alguien se fue, lo
 *  expulsaron o lo banearon. Cada uno tiene sus propios canales; sin canales
 *  asignados, ese anuncio está desactivado. */
export const event = {
  name: Events.GuildMemberRemove,
  once: false,
  async execute(member: GuildMember | PartialGuildMember) {
    if (member.user?.bot) return;
    const guild = member.guild;
    try {
      // Si ninguno de los tres anuncios tiene canales, no hace falta clasificar.
      const channelsByKind = Object.fromEntries(
        await Promise.all(
          (Object.keys(FEATURE) as Departure[]).map(async (k) => [k, await getCommandChannels(guild.id, FEATURE[k])] as const),
        ),
      ) as Record<Departure, string[]>;
      if (!Object.values(channelsByKind).some((ids) => ids.length)) return;

      const kind = await classifyDeparture(guild, member.id).catch((err) => {
        console.error("[Departure] Could not classify departure:", err);
        return "leave" as const;
      });
      const channelIds = channelsByKind[kind];
      if (!channelIds.length) return;

      // Un miembro parcial puede no traer apodo: nombre global o username.
      const name = member.nickname ?? member.user?.globalName ?? member.user?.username ?? "Un héroe";
      const container = new ContainerBuilder()
        .setAccentColor(COLOR_SECONDARY)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(TEXT[kind](name)));

      for (const id of channelIds) {
        const channel = guild.channels.cache.get(id);
        if (!channel?.isSendable()) continue;
        await channel
          .send({ flags: MessageFlags.IsComponentsV2, components: [container], allowedMentions: { parse: [] } })
          .catch((err) => console.error(`[Departure] Failed to post ${kind} in ${id}:`, err));
      }
    } catch (err) {
      console.error("[Departure] GuildMemberRemove failed:", err);
    }
  },
};
