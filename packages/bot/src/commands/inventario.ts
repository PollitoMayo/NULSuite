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
import { getUserInventory, useItem } from "../services/economy.js";
import { T } from "../texts.js";
import { buildUsedContainer, buildErrorContainer } from "./usar.js";
import { COLOR_ERROR, COLOR_PRIMARY } from "../theme.js";

function buildEmptyInventoryContainer(): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(COLOR_ERROR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(T.economy.inventario.empty));
}

export const INVENTORY_BUTTON_PREFIX = "inv:";

const PAGE_SIZE = 6;
const DEFAULT_ITEM_EMOJI = "📦";

async function buildInventoryContainer(
  guildId:   string,
  discordId: string,
  username:  string,
  page:      number,
): Promise<{ container: ContainerBuilder; totalPages: number } | null> {
  const items = await getUserInventory(guildId, discordId);
  if (items.length === 0) return null;

  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const clamped    = Math.min(Math.max(1, Math.floor(page)), totalPages);
  const offset     = (clamped - 1) * PAGE_SIZE;
  const pageItems  = items.slice(offset, offset + PAGE_SIZE);

  const container = new ContainerBuilder()
    .setAccentColor(COLOR_PRIMARY)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(T.economy.inventario.header(username)))
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small),
    );

  for (const it of pageItems) {
    const emoji = it.emoji || DEFAULT_ITEM_EMOJI;
    const section = new SectionBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          T.economy.inventario.itemLine(emoji, it.name, it.quantity, it.description),
        ),
      )
      .setButtonAccessory(
        new ButtonBuilder()
          .setCustomId(`${INVENTORY_BUTTON_PREFIX}u:${it.id}`)
          .setStyle(ButtonStyle.Primary)
          .setLabel(T.economy.inventario.useButton),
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
  // Slot-suffixed customIds so disabled nav buttons on the first/last page
  // don't collide (Components V2 enforces uniqueness even when disabled).
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${INVENTORY_BUTTON_PREFIX}p:1:first`)
      .setEmoji("⏮️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atStart),
    new ButtonBuilder()
      .setCustomId(`${INVENTORY_BUTTON_PREFIX}p:${Math.max(1, current - 1)}:prev`)
      .setEmoji("◀️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atStart),
    new ButtonBuilder()
      .setCustomId(`${INVENTORY_BUTTON_PREFIX}noop`)
      .setLabel(T.economy.inventario.pageFooter(current, totalPages))
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`${INVENTORY_BUTTON_PREFIX}p:${Math.min(totalPages, current + 1)}:next`)
      .setEmoji("▶️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atEnd),
    new ButtonBuilder()
      .setCustomId(`${INVENTORY_BUTTON_PREFIX}p:${totalPages}:last`)
      .setEmoji("⏭️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atEnd),
  );
}

export async function handleInventoryButton(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.guildId) {
    await interaction.reply({
      flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
      components: [buildErrorContainer(T.economy.common.guildOnlyShort)],
    });
    return;
  }

  const rest = interaction.customId.slice(INVENTORY_BUTTON_PREFIX.length);

  if (rest === "noop") {
    await interaction.deferUpdate();
    return;
  }

  if (rest.startsWith("p:")) {
    const page = parseInt(rest.slice(2).split(":")[0], 10);
    if (!Number.isFinite(page)) {
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(T.economy.inventario.invalidButton)],
      });
      return;
    }
    const built = await buildInventoryContainer(
      interaction.guildId,
      interaction.user.id,
      interaction.user.username,
      page,
    );
    if (!built) {
      await interaction.update({ components: [buildEmptyInventoryContainer()] });
      return;
    }
    await interaction.update({ components: [built.container] });
    return;
  }

  if (rest.startsWith("u:")) {
    const itemId = rest.slice(2);
    const result = await useItem({
      guildId:   interaction.guildId,
      discordId: interaction.user.id,
      username:  interaction.user.username,
      itemId,
    });

    if (!result.ok) {
      const msg = result.reason === "NOT_OWNED"
        ? T.economy.inventario.notOwned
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
    return;
  }

  await interaction.reply({
    flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    components: [buildErrorContainer(T.economy.inventario.invalidButton)],
  });
}

export const topLevelCommand: TopLevelCommand = {
  data: new SlashCommandBuilder()
    .setName("inventario")
    .setDescription(T.economy.inventario.description),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(T.economy.common.guildOnly)],
      });
      return;
    }

    const built = await buildInventoryContainer(
      interaction.guildId,
      interaction.user.id,
      interaction.user.username,
      1,
    );
    if (!built) {
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildEmptyInventoryContainer()],
      });
      return;
    }

    await interaction.reply({
      flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
      components: [built.container],
    });
  },
};
