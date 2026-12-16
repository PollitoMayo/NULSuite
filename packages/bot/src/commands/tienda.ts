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
import { TopLevelCommand } from "../types/Command.js";
import { buyItem, listGuildItems } from "../services/economy.js";
import { T } from "../texts.js";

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
    .setAccentColor(0xfaa61a)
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
    await interaction.reply({ content: T.economy.common.guildOnlyShort, flags: MessageFlags.Ephemeral });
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
      await interaction.reply({ content: T.economy.tienda.invalidButton, flags: MessageFlags.Ephemeral });
      return;
    }
    const built = await buildShopContainer(interaction.guildId, page);
    if (!built) {
      const emptyContainer = new ContainerBuilder()
        .setAccentColor(0xfaa61a)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(T.economy.tienda.empty));
      await interaction.update({ components: [emptyContainer] });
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
        await interaction.reply({ content: T.economy.tienda.itemGone, flags: MessageFlags.Ephemeral });
        return;
      }
      await interaction.reply({
        content: T.economy.tienda.insufficient(result.need!, result.have!),
        flags:   MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.reply({
      content: T.economy.tienda.bought(result.item.emoji || DEFAULT_ITEM_EMOJI, result.item.name, result.bought),
    });
    return;
  }

  await interaction.reply({ content: T.economy.tienda.invalidButton, flags: MessageFlags.Ephemeral });
}

export const topLevelCommand: TopLevelCommand = {
  data: new SlashCommandBuilder()
    .setName("tienda")
    .setDescription(T.economy.tienda.description),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({ content: T.economy.common.guildOnly, flags: MessageFlags.Ephemeral });
      return;
    }

    const built = await buildShopContainer(interaction.guildId, 1);
    if (!built) {
      await interaction.reply({ content: T.economy.tienda.empty, flags: MessageFlags.Ephemeral });
      return;
    }

    await interaction.reply({
      flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
      components: [built.container],
    });
  },
};
