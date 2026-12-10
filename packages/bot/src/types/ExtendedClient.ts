import { Client, Collection, GatewayIntentBits } from "discord.js";
import { Command, ContextMenuCommand } from "./Command.js";

export class ExtendedClient extends Client {
  commands:            Collection<string, Command>            = new Collection();
  contextMenuCommands: Collection<string, ContextMenuCommand> = new Collection();

  constructor() {
    super({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers, // privileged — enable in Discord Developer Portal
      ],
    });
  }
}
