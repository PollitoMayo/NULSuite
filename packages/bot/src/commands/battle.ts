import { SlashCommandSubcommandGroupBuilder } from "discord.js";
import type { CommandGroup } from "../types/Command.js";

import { init } from "./battle/init.js";

export const commandGroup: CommandGroup = {
  data: new SlashCommandSubcommandGroupBuilder()
    .setName("battle")
    .setDescription("Comandos de batalla")
    .addSubcommand(init.data),
  subcommands: { init },
};
