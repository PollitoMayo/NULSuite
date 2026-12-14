import type {
  ThreadChannel,
  GuildBasedChannel,
  GuildTextBasedChannel,
} from "discord.js";
import { ChannelType } from "discord.js";
import { ROL_CHANNEL_IDS, ROL_EXPORT_ENABLED } from "../config.js";

export type AnyChannel =
  | GuildBasedChannel
  | GuildTextBasedChannel
  | ThreadChannel;

export type ChannelContext = {
  channel: { id: string; name: string };
  thread: { id: string; name: string } | null;
  category: { id: string; name: string } | null;
};

/** File/folder names are the raw Discord ID — the human name lives in the
 *  frontmatter, not in the filename. This makes paths immune to renames in
 *  Discord so your Obsidian links don't break. */
export function channelDirName(channel: { id: string }): string {
  return channel.id;
}

export function threadFileBase(thread: { id: string }): string {
  return thread.id;
}

/** Resolves the enclosing text channel for a thread, or returns the channel
 *  itself when it's already a text/announcement/forum channel. */
export function parentTextChannel(
  channel: AnyChannel,
): { id: string; name: string; parentId: string | null } | null {
  if ("isThread" in channel && channel.isThread()) {
    const p = (channel as ThreadChannel).parent;
    if (!p) return null;
    return { id: p.id, name: p.name, parentId: p.parentId };
  }
  const anyCh = channel as GuildBasedChannel;
  if (
    anyCh.type === ChannelType.GuildText ||
    anyCh.type === ChannelType.GuildAnnouncement ||
    anyCh.type === ChannelType.GuildForum
  ) {
    return {
      id: anyCh.id,
      name: anyCh.name,
      parentId: (anyCh as unknown as { parentId: string | null }).parentId,
    };
  }
  return null;
}

/** Collects the human-readable context for a message: its channel, enclosing
 *  category (if any) and thread (if the message is in one). */
export function resolveContext(channel: AnyChannel): ChannelContext | null {
  const parent = parentTextChannel(channel);
  if (!parent) return null;
  const thread =
    "isThread" in channel && channel.isThread()
      ? (channel as ThreadChannel)
      : null;

  let category: { id: string; name: string } | null = null;
  const guild = "guild" in channel ? channel.guild : null;
  if (guild && parent.parentId) {
    const cat = guild.channels.cache.get(parent.parentId);
    if (cat && cat.type === ChannelType.GuildCategory) {
      category = { id: cat.id, name: cat.name };
    }
  }

  return {
    channel: { id: parent.id, name: parent.name },
    thread: thread ? { id: thread.id, name: thread.name } : null,
    category,
  };
}

/** True when the channel (or its parent, if it's a thread) is in the
 *  whitelist. */
export function isAllowedChannel(
  channel: AnyChannel | null | undefined,
): boolean {
  if (!ROL_EXPORT_ENABLED || !channel) return false;
  const parent = parentTextChannel(channel);
  if (!parent) return false;
  return ROL_CHANNEL_IDS.has(parent.id);
}
