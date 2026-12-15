import { Events, type Message, type PartialMessage } from "discord.js";
import { removeMessage } from "../services/rolExport.js";

export const event = {
  name: Events.MessageDelete,
  once: false,
  async execute(message: Message | PartialMessage) {
    try {
      await removeMessage(message);
    } catch (err) {
      console.error("[RolExport] removeMessage failed:", err);
    }
  },
};
