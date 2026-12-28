import { Events, type GuildMember } from "discord.js";
import { upsertGuildMember } from "../services/guildMembers.js";

/** Mantiene `guild_members` al día para el panel (Ajustes → Administradores). */
export const event = {
  name: Events.GuildMemberUpdate,
  once: false,
  async execute(_old: unknown, member: GuildMember) {
    try {
      await upsertGuildMember(member);
    } catch (err) {
      console.error("[Members] GuildMemberUpdate failed:", err);
    }
  },
};
