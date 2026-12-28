import {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  ContainerBuilder,
  MessageFlags,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SlashCommandBuilder,
  TextDisplayBuilder,
} from "discord.js";
import { TopLevelCommand } from "../types/Command.js";
import { getUserInventory, useItem } from "../services/economy.js";
import { T } from "../texts.js";
import { COLOR_ERROR, COLOR_PRIMARY } from "../theme.js";

const DEFAULT_ITEM_EMOJI = "📦";

/** Comprobante V2 de uso (barra primaria): título + subtítulo, item usado y
 *  pie con lo que queda. Se comparte entre `/usar` y el botón de `/inventario`.
 *  Siempre se usa de a una unidad. */
export function buildUsedContainer(emoji: string, name: string, remaining: number): ContainerBuilder {
  const U = T.economy.usar;
  const divider = () =>
    new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
  return new ContainerBuilder()
    .setAccentColor(COLOR_PRIMARY)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(U.receiptTitle))
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(U.used(emoji, name, 1)))
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(U.remaining(name, remaining)));
}

/** V2 container con la barra `COLOR_ERROR` para fallos/errores efímeros a lo
 *  largo de los comandos de economía. */
export function buildErrorContainer(message: string): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(COLOR_ERROR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(message));
}

export const topLevelCommand: TopLevelCommand = {
  data: new SlashCommandBuilder()
    .setName("usar")
    .setDescription(T.economy.usar.description)
    .addStringOption((opt) =>
      opt.setName("item")
         .setDescription(T.economy.usar.optionItemDesc)
         .setRequired(true)
         .setAutocomplete(true),
    ),

  async autocomplete(interaction: AutocompleteInteraction) {
    if (!interaction.guildId) { await interaction.respond([]); return; }
    const focused = interaction.options.getFocused().toLowerCase();
    const items = await getUserInventory(interaction.guildId, interaction.user.id);
    const filtered = items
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

    const itemId = interaction.options.getString("item", true);
    const result = await useItem({
      guildId:   interaction.guildId,
      discordId: interaction.user.id,
      username:  interaction.user.username,
      itemId,
    });

    if (!result.ok) {
      const msg = result.reason === "NOT_OWNED"
        ? T.economy.usar.notOwned
        : T.economy.usar.itemGone;
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(msg)],
      });
      return;
    }

    await interaction.reply({
      flags:      MessageFlags.IsComponentsV2,
      components: [buildUsedContainer(result.item.emoji || DEFAULT_ITEM_EMOJI, result.item.name, result.remaining)],
    });
  },
};
