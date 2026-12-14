import { Client, Collection, GatewayIntentBits } from "discord.js";
import { Command, ContextMenuCommand, TopLevelCommand } from "./Command.js";

export class ExtendedClient extends Client {
  commands:            Collection<string, Command>            = new Collection();
  contextMenuCommands: Collection<string, ContextMenuCommand> = new Collection();
  topLevelCommands:    Collection<string, TopLevelCommand>    = new Collection();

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
