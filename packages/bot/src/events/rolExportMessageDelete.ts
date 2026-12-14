import { Events, type Message, type PartialMessage } from "discord.js";
import { appendDelete } from "../services/rolExport.js";

export const event = {
  name: Events.MessageDelete,
  once: false,
  async execute(message: Message | PartialMessage) {
    try {
      await appendDelete(message);
    } catch (err) {
      console.error("[RolExport] appendDelete failed:", err);
    }
  },
};
