import { ChannelType, Events, type ThreadChannel } from "discord.js";
import { promises as fs } from "fs";
import { ensureThreadFiles, buildCreateRecord, jsonlPathFor } from "../services/rolExport.js";
import { regenerateMdFromJsonl } from "../services/mdExport.js";
import { isAllowedChannel } from "../services/rolShared.js";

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
      if (!isAllowedChannel(thread)) return;

      // Capture the starter message into the thread's JSONL as an
      // isStarter create. The MD renderer will inline it at the top.
      const starter = await thread.fetchStarterMessage().catch(() => null);
      if (!starter) return;

      const path = jsonlPathFor(thread);
      if (!path) return;
      const record = buildCreateRecord(starter, {
        isStarter: true,
        overrideChannel: thread,
      });
      await fs.appendFile(path, JSON.stringify(record) + "\n", "utf8");
      await regenerateMdFromJsonl(path);
    } catch (err) {
      console.error("[RolExport] threadCreate failed:", err);
    }
  },
};
