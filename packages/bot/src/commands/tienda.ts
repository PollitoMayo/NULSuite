import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChatInputCommandInteraction,
  ContainerBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SlashCommandBuilder,
  TextDisplayBuilder,
} from "discord.js";
import type { Item } from "@nul/shared";
import { TopLevelCommand } from "../types/Command.js";
import { buyItem, listGuildItems } from "../services/economy.js";
import { T } from "../texts.js";
import { COLOR_ERROR, COLOR_PRIMARY } from "../theme.js";
import { buildErrorContainer } from "./usar.js";

function buildEmptyShopContainer(): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(COLOR_ERROR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(T.economy.tienda.empty));
}

/** Boleta V2 de compra exitosa (barra primaria): título + subtítulo, detalle
 *  con total y agradecimiento. Se comparte entre `/comprar` y el botón de
 *  compra de `/tienda`. */
export function buildBoughtContainer(item: Item, bought: number): ContainerBuilder {
  const S = T.economy.tienda;
  const amount = item.price * bought;
  const divider = () =>
    new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
  return new ContainerBuilder()
    .setAccentColor(COLOR_PRIMARY)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(S.receiptTitle))
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `${S.receiptLine(item.emoji || DEFAULT_ITEM_EMOJI, item.name, bought)}\n${S.receiptTotal(amount)}`,
      ),
    )
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(S.receiptThanks));
}

/** Mensaje V2 de dinero insuficiente (barra de error). Se comparte entre
 *  `/comprar` y el botón de compra de `/tienda`. */
export function buildInsufficientContainer(need: number, have: number): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(COLOR_ERROR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(T.economy.tienda.insufficientTitle))
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(T.economy.tienda.insufficient(need, have)),
    );
}

export const SHOP_BUTTON_PREFIX = "shop:";

const PAGE_SIZE = 6;
const DEFAULT_ITEM_EMOJI = "📦";

async function buildShopContainer(guildId: string, page: number): Promise<{
  container: ContainerBuilder;
  totalPages: number;
} | null> {
  const items = await listGuildItems(guildId);
  if (items.length === 0) return null;

  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const clamped    = Math.min(Math.max(1, Math.floor(page)), totalPages);
  const offset     = (clamped - 1) * PAGE_SIZE;
  const pageItems  = items.slice(offset, offset + PAGE_SIZE);

  const container = new ContainerBuilder()
    .setAccentColor(COLOR_PRIMARY)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(T.economy.tienda.header))
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small),
    );

  for (const it of pageItems) {
    const emoji = it.emoji || DEFAULT_ITEM_EMOJI;
    const section = new SectionBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(T.economy.tienda.itemLine(emoji, it.name, it.description)),
      )
      .setButtonAccessory(
        new ButtonBuilder()
          .setCustomId(`${SHOP_BUTTON_PREFIX}b:${it.id}`)
          .setStyle(ButtonStyle.Success)
          .setEmoji("🪙")
          .setLabel(T.economy.tienda.priceLabel(it.price)),
      );
    container.addSectionComponents(section);
  }

  container.addSeparatorComponents(
    new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small),
  );
  container.addActionRowComponents(buildNavRow(clamped, totalPages));

  return { container, totalPages };
}

function buildNavRow(current: number, totalPages: number): ActionRowBuilder<ButtonBuilder> {
  const atStart = current <= 1;
  const atEnd   = current >= totalPages;
  // Unique suffix per slot — when nav buttons share a target page (e.g. on
  // the first page both ⏮ and ◀ point at page 1) Discord rejects the row for
  // duplicate custom IDs, even if the buttons are disabled.
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${SHOP_BUTTON_PREFIX}p:1:first`)
      .setEmoji("⏮️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atStart),
    new ButtonBuilder()
      .setCustomId(`${SHOP_BUTTON_PREFIX}p:${Math.max(1, current - 1)}:prev`)
      .setEmoji("◀️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atStart),
    new ButtonBuilder()
      .setCustomId(`${SHOP_BUTTON_PREFIX}noop`)
      .setLabel(T.economy.tienda.pageFooter(current, totalPages))
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`${SHOP_BUTTON_PREFIX}p:${Math.min(totalPages, current + 1)}:next`)
      .setEmoji("▶️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atEnd),
    new ButtonBuilder()
      .setCustomId(`${SHOP_BUTTON_PREFIX}p:${totalPages}:last`)
      .setEmoji("⏭️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atEnd),
  );
}

export async function handleShopButton(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.guildId) {
    await interaction.reply({
      flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
      components: [buildErrorContainer(T.economy.common.guildOnlyShort)],
    });
    return;
  }

  const rest = interaction.customId.slice(SHOP_BUTTON_PREFIX.length);

  if (rest === "noop") {
    await interaction.deferUpdate();
    return;
  }

  if (rest.startsWith("p:")) {
    // Payload is `<page>` or `<page>:<slot>` — the slot suffix exists only to
    // keep nav-button customIds unique; we don't need it to route.
    const page = parseInt(rest.slice(2).split(":")[0], 10);
    if (!Number.isFinite(page)) {
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(T.economy.tienda.invalidButton)],
      });
      return;
    }
    const built = await buildShopContainer(interaction.guildId, page);
    if (!built) {
      await interaction.update({ components: [buildEmptyShopContainer()] });
      return;
    }
    await interaction.update({ components: [built.container] });
    return;
  }

  if (rest.startsWith("b:")) {
    const itemId = rest.slice(2);
    const result = await buyItem({
      guildId:   interaction.guildId,
      discordId: interaction.user.id,
      username:  interaction.user.username,
      itemId,
    });

    if (!result.ok) {
      if (result.reason === "ITEM_NOT_FOUND") {
        await interaction.reply({
          flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
          components: [buildErrorContainer(T.economy.tienda.itemGone)],
        });
        return;
      }
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildInsufficientContainer(result.need!, result.have!)],
      });
      return;
    }

    await interaction.reply({
      flags:      MessageFlags.IsComponentsV2,
      components: [buildBoughtContainer(result.item, result.bought)],
    });
    return;
  }

  await interaction.reply({
    flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    components: [buildErrorContainer(T.economy.tienda.invalidButton)],
  });
}

export const topLevelCommand: TopLevelCommand = {
  data: new SlashCommandBuilder()
    .setName("tienda")
    .setDescription(T.economy.tienda.description),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(T.economy.common.guildOnly)],
      });
      return;
    }

    const built = await buildShopContainer(interaction.guildId, 1);
    if (!built) {
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildEmptyShopContainer()],
      });
      return;
    }

    await interaction.reply({
      flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
      components: [built.container],
    });
  },
};
