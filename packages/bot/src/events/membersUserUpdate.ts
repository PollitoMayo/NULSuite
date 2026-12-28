import { Events, type PartialUser, type User } from "discord.js";
import { upsertGuildMember } from "../services/guildMembers.js";

/** Cambios del perfil global (avatar, nombre, username) no disparan
 *  GuildMemberUpdate en discord.js: solo llegan como UserUpdate. Sin esto,
 *  `guild_members` guarda el avatar viejo hasta que el bot se reinicia. */
export const event = {
  name: Events.UserUpdate,
  once: false,
  async execute(_old: User | PartialUser, user: User) {
    for (const guild of user.client.guilds.cache.values()) {
      const member = guild.members.cache.get(user.id);
      if (!member) continue;
      await upsertGuildMember(member).catch((err) =>
        console.error(`[Members] UserUpdate failed for ${guild.id}:`, err),
      );
    }
  },
};
