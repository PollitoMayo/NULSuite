import { ChannelType, Events, type ThreadChannel } from "discord.js";
import { ensureThreadFiles } from "../services/rolExport.js";
import { ensureThreadStarterMd } from "../services/mdExport.js";

export const event = {
  name: Events.ThreadCreate,
  once: false,
  async execute(thread: ThreadChannel, newlyCreated: boolean) {
    if (!newlyCreated) return; // discord fires this on cache hits too
    try {
      // Private threads need the bot to be a member to receive future
      // messages. Public threads auto-deliver.
      if (thread.type === ChannelType.PrivateThread && !thread.joined) {
        await thread.join().catch(() => {});
      }
      await ensureThreadFiles(thread);
      await ensureThreadStarterMd(thread);
    } catch (err) {
      console.error("[RolExport] threadCreate failed:", err);
    }
  },
};
