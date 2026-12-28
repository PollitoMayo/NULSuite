import { ContainerBuilder, Events, MessageFlags, TextDisplayBuilder, type GuildMember, type PartialGuildMember } from "discord.js";
import { FAREWELL_FEATURE, getCommandChannels } from "../services/commandChannels.js";
import { T } from "../texts.js";
import { COLOR_SECONDARY } from "../theme.js";

/** Evento "despedida": anuncia en los canales asignados desde el panel
 *  (B.E.L.L → Eventos) que alguien se fue. Sin canales asignados, no hace nada. */
export const event = {
  name: Events.GuildMemberRemove,
  once: false,
  async execute(member: GuildMember | PartialGuildMember) {
    if (member.user?.bot) return;
    try {
      const channelIds = await getCommandChannels(member.guild.id, FAREWELL_FEATURE);
      if (!channelIds.length) return;

      // Un miembro parcial puede no traer apodo: nombre global o username.
      const name = member.nickname ?? member.user?.globalName ?? member.user?.username ?? "Un héroe";
      const container = new ContainerBuilder()
        .setAccentColor(COLOR_SECONDARY)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(T.events.farewell(name)));

      for (const id of channelIds) {
        const channel = member.guild.channels.cache.get(id);
        if (!channel?.isSendable()) continue;
        await channel
          .send({ flags: MessageFlags.IsComponentsV2, components: [container], allowedMentions: { parse: [] } })
          .catch((err) => console.error(`[Farewell] Failed to post in ${id}:`, err));
      }
    } catch (err) {
      console.error("[Farewell] GuildMemberRemove failed:", err);
    }
  },
};
