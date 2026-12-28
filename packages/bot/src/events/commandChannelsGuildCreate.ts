import { Events, type Guild } from "discord.js";
import { syncGuildChannels } from "../services/commandChannels.js";
import { syncGuildMembers } from "../services/guildMembers.js";

/** El bot entró a un guild nuevo: registra sus canales y miembros para el panel. */
export const event = {
  name: Events.GuildCreate,
  once: false,
  async execute(guild: Guild) {
    await syncGuildChannels(guild).catch((err) =>
      console.error(`[Channels] Sync failed for ${guild.id}:`, err),
    );
    await syncGuildMembers(guild).catch((err) =>
      console.error(`[Members] Sync failed for ${guild.id}:`, err),
    );
  },
};
