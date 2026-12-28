import { Events, type NonThreadGuildBasedChannel } from "discord.js";
import { scheduleGuildChannelSync } from "../services/commandChannels.js";

/** Mantiene `guild_channels` al día para el panel de comandos. */
export const event = {
  name: Events.ChannelUpdate,
  once: false,
  async execute(_old: unknown, channel: NonThreadGuildBasedChannel) {
    const guild = channel.guild;
    if (guild) scheduleGuildChannelSync(guild);
  },
};
