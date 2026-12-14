import { Events, type NonThreadGuildBasedChannel } from "discord.js";
import { ensureChannelFiles } from "../services/rolExport.js";

export const event = {
  name: Events.ChannelCreate,
  once: false,
  async execute(channel: NonThreadGuildBasedChannel) {
    try {
      await ensureChannelFiles(channel);
    } catch (err) {
      console.error("[RolExport] channelCreate failed:", err);
    }
  },
};
