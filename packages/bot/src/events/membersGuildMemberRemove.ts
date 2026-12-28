import { Events, type GuildMember, type PartialGuildMember } from "discord.js";
import { removeGuildMember } from "../services/guildMembers.js";

/** Mantiene `guild_members` al día para el panel (Ajustes → Administradores). */
export const event = {
  name: Events.GuildMemberRemove,
  once: false,
  async execute(member: GuildMember | PartialGuildMember) {
    try {
      await removeGuildMember(member);
    } catch (err) {
      console.error("[Members] GuildMemberRemove failed:", err);
    }
  },
};
