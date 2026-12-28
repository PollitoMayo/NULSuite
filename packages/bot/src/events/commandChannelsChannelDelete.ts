import { Events, type DMChannel, type NonThreadGuildBasedChannel } from "discord.js";
import { scheduleGuildChannelSync } from "../services/commandChannels.js";

/** Mantiene `guild_channels` al día para el panel de comandos. */
export const event = {
  name: Events.ChannelDelete,
  once: false,
  async execute(channel: DMChannel | NonThreadGuildBasedChannel) {
    const guild = "guild" in channel ? channel.guild : null;
    if (guild) scheduleGuildChannelSync(guild);
  },
};
