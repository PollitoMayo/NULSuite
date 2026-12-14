import { Events, type ThreadChannel } from "discord.js";
import { updateThreadStateMd } from "../services/mdExport.js";

export const event = {
  name: Events.ThreadUpdate,
  once: false,
  async execute(_old: ThreadChannel, newThread: ThreadChannel) {
    try {
      await updateThreadStateMd(newThread);
    } catch (err) {
      console.error("[RolExport] threadUpdate failed:", err);
    }
  },
};
