import { Client, Collection, GatewayIntentBits, Partials } from "discord.js";
import { ContextMenuCommand, TopLevelCommand } from "./Command.js";

export class ExtendedClient extends Client {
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
      // Required so MessageUpdate/MessageDelete fire for messages not in
      // the local cache (every historical message qualifies).
      // GuildMember: para que GuildMemberRemove llegue aunque el miembro no
      // esté en caché (lo usan "despedida", "expulsion" y "baneo").
      partials: [Partials.Message, Partials.Channel, Partials.GuildMember],
    });
  }
}
