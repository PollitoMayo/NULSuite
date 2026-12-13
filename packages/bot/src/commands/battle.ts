import { SlashCommandSubcommandGroupBuilder } from "discord.js";
import type { CommandGroup } from "../types/Command.js";
import { T } from "../texts.js";

import { init } from "./battle/init.js";

export const commandGroup: CommandGroup = {
  data: new SlashCommandSubcommandGroupBuilder()
    .setName("battle")
    .setDescription(T.commands.battle.groupDescription)
    .addSubcommand(init.data),
  subcommands: { init },
};
