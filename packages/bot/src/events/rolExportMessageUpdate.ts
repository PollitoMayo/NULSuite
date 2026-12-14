import { Events, type Message, type PartialMessage } from "discord.js";
import { appendEdit } from "../services/rolExport.js";

export const event = {
  name: Events.MessageUpdate,
  once: false,
  async execute(
    _oldMessage: Message | PartialMessage,
    newMessage: Message | PartialMessage,
  ) {
    try {
      let msg: Message;
      if (newMessage.partial) {
        try {
          msg = await newMessage.fetch();
        } catch (err) {
          // Message probably deleted between the edit and our fetch, or we
          // lack permissions. Nothing to record.
          console.warn(
            "[RolExport] Could not fetch edited partial:",
            (err as Error).message,
          );
          return;
        }
      } else {
        msg = newMessage as Message;
      }
      await appendEdit(msg);
    } catch (err) {
      console.error("[RolExport] appendEdit failed:", err);
    }
  },
};
