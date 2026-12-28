import { and, eq, notInArray } from "drizzle-orm";
import type { Client, Guild, GuildMember, PartialGuildMember } from "discord.js";
import { guildMembers } from "@nul/shared";
import { db } from "../db/client.js";

function toRow(m: GuildMember) {
  return {
    guildId:     m.guild.id,
    discordId:   m.id,
    username:    m.user.username,
    displayName: m.displayName,
    avatarUrl:   m.displayAvatarURL({ size: 64, extension: "png" }),
  };
}

/** Inserta o actualiza un miembro (los bots se ignoran). */
export async function upsertGuildMember(m: GuildMember): Promise<void> {
  if (m.user.bot) return;
  const row = toRow(m);
  await db
    .insert(guildMembers)
    .values(row)
    .onConflictDoUpdate({
      target: [guildMembers.guildId, guildMembers.discordId],
      set: { username: row.username, displayName: row.displayName, avatarUrl: row.avatarUrl, updatedAt: new Date() },
    });
}

export async function removeGuildMember(m: GuildMember | PartialGuildMember): Promise<void> {
  await db
    .delete(guildMembers)
    .where(and(eq(guildMembers.guildId, m.guild.id), eq(guildMembers.discordId, m.id)));
}

/** Trae todos los miembros del guild desde Discord (requiere el intent
 *  Server Members) y reescribe `guild_members` para ese guild. */
export async function syncGuildMembers(guild: Guild): Promise<void> {
  const fetched = await guild.members.fetch();
  const rows = fetched.filter((m) => !m.user.bot).map(toRow);
  await db.transaction(async (tx) => {
    for (const row of rows) {
      await tx
        .insert(guildMembers)
        .values(row)
        .onConflictDoUpdate({
          target: [guildMembers.guildId, guildMembers.discordId],
          set: { username: row.username, displayName: row.displayName, avatarUrl: row.avatarUrl, updatedAt: new Date() },
        });
    }
    const ids = rows.map((r) => r.discordId);
    await tx.delete(guildMembers).where(
      ids.length
        ? and(eq(guildMembers.guildId, guild.id), notInArray(guildMembers.discordId, ids))
        : eq(guildMembers.guildId, guild.id),
    );
  });
}

export async function syncAllGuildMembers(client: Client): Promise<void> {
  for (const guild of client.guilds.cache.values()) {
    await syncGuildMembers(guild).catch((err) =>
      console.error(`[Members] Sync failed for ${guild.id}:`, err),
    );
  }
  console.log(`[Members] Synced members for ${client.guilds.cache.size} guild(s).`);
}
