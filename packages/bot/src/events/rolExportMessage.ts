import { Events, type Message } from "discord.js";
import { appendMessage, isAllowedChannel } from "../services/rolExport.js";

export const event = {
  name: Events.MessageCreate,
  once: false,
  async execute(message: Message) {
    if (message.inGuild() && !message.author.bot) {
      const ch = message.channel;
      const isThread = "isThread" in ch && ch.isThread();
      const parentId = isThread
        ? (ch as unknown as { parentId: string | null }).parentId
        : ch.id;
      const allowed = isAllowedChannel(ch);
      console.log(
        `[RolExport] msg channel=${ch.id}(${"name" in ch ? ch.name : "?"}) ` +
          `parent=${parentId ?? "null"} thread=${isThread} allowed=${allowed}`,
      );
    }
    try {
      await appendMessage(message);
    } catch (err) {
      console.error("[RolExport] appendMessage failed:", err);
    }
  },
};
