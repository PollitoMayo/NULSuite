import {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  ContainerBuilder,
  MessageFlags,
  SlashCommandBuilder,
  TextDisplayBuilder,
} from "discord.js";
import { TopLevelCommand } from "../types/Command.js";
import { grantDirect, listGuildItems } from "../services/economy.js";
import { isBotAdmin } from "../config.js";
import { T } from "../texts.js";
import { buildErrorContainer } from "./usar.js";
import { COLOR_PRIMARY } from "../theme.js";

const DEFAULT_ITEM_EMOJI = "📦";

export const topLevelCommand: TopLevelCommand = {
  data: new SlashCommandBuilder()
    .setName("recompensa")
    .setDescription(T.economy.recompensa.description)
    .addUserOption((opt) =>
      opt.setName("usuario")
         .setDescription(T.economy.recompensa.optionUserDesc)
         .setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt.setName("dinero")
         .setDescription(T.economy.recompensa.optionMoneyDesc)
         .setMinValue(1),
    )
    .addStringOption((opt) =>
      opt.setName("item")
         .setDescription(T.economy.recompensa.optionItemDesc)
         .setAutocomplete(true),
    )
    .addIntegerOption((opt) =>
      opt.setName("cantidad")
         .setDescription(T.economy.recompensa.optionQuantityDesc)
         .setMinValue(1)
         .setMaxValue(100),
    ),

  async autocomplete(interaction: AutocompleteInteraction) {
    if (!interaction.guildId) { await interaction.respond([]); return; }
    const focused = interaction.options.getFocused().toLowerCase();
    const guildItems = await listGuildItems(interaction.guildId);
    const filtered = guildItems
      .filter((it) => !focused || it.name.toLowerCase().includes(focused))
      .slice(0, 25)
      .map((it) => ({
        name:  `${it.emoji ? it.emoji + " " : ""}${it.name}`.slice(0, 100),
        value: it.id,
      }));
    await interaction.respond(filtered);
  },

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(T.economy.common.guildOnly)],
      });
      return;
    }
    if (!isBotAdmin(interaction.user.id)) {
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(T.economy.recompensa.noPermission)],
      });
      return;
    }

    const target   = interaction.options.getUser("usuario", true);
    const money    = interaction.options.getInteger("dinero") ?? undefined;
    const itemId   = interaction.options.getString("item")   ?? undefined;
    const quantity = interaction.options.getInteger("cantidad") ?? undefined;

    if (target.bot) {
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(T.economy.recompensa.botCantReceive)],
      });
      return;
    }
    if (!money && !itemId) {
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(T.economy.recompensa.nothingToGrant)],
      });
      return;
    }

    const result = await grantDirect({
      guildId:         interaction.guildId,
      targetDiscordId: target.id,
      targetUsername:  target.username,
      fromDiscordId:   interaction.user.id,
      fromUsername:    interaction.user.username,
      money,
      itemId,
      itemQuantity:    quantity,
    });

    if (!result.ok) {
      const msg = result.reason === "ITEM_NOT_FOUND"
        ? T.economy.recompensa.itemGone
        : T.economy.recompensa.nothingToGrant;
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(msg)],
      });
      return;
    }

    const lines: string[] = [];
    if (result.money > 0) lines.push(T.economy.recompensa.moneyLine(result.money));
    if (result.item) {
      lines.push(T.economy.recompensa.itemLine(
        result.item.emoji || DEFAULT_ITEM_EMOJI,
        result.item.name,
        result.itemQuantity,
      ));
    }

    const container = new ContainerBuilder()
      .setAccentColor(COLOR_PRIMARY)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `### ${T.economy.recompensa.title(target.toString())}\n${lines.join("\n")}\n-# ${T.economy.recompensa.footer(interaction.user.username)}`,
        ),
      );

    await interaction.reply({
      flags:      MessageFlags.IsComponentsV2,
      components: [container],
    });
  },
};
