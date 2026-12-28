import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChatInputCommandInteraction,
  ContainerBuilder,
  MessageFlags,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SlashCommandBuilder,
  TextDisplayBuilder,
} from "discord.js";
import { TopLevelCommand } from "../types/Command.js";
import { getLeaderboardPage, getUserRank } from "../services/economy.js";
import { T } from "../texts.js";
import { COLOR_PRIMARY } from "../theme.js";
import { buildErrorContainer } from "./usar.js";

export const RANKING_BUTTON_PREFIX = "rank:";

const PAGE_SIZE = 10;
/** Viewers ranked at or above this position get the NDN interview message;
 *  everyone else gets no closing text. */
const TOP_RANK_LIMIT = 10;

/** Escapes Discord markdown so usernames with `_`, `*`, `~`, etc. render literally. */
function escapeMd(s: string): string {
  return s.replace(/([\\*_~`>|])/g, "\\$1");
}

async function renderPage(
  guildId:         string,
  viewerDiscordId: string,
  page:            number,
): Promise<ContainerBuilder | null> {
  const { total } = await getLeaderboardPage(guildId, 0, 1);
  if (!total) return null;

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const clamped    = Math.min(Math.max(1, Math.floor(page)), totalPages);
  const offset     = (clamped - 1) * PAGE_SIZE;

  const [{ rows }, viewerRank] = await Promise.all([
    getLeaderboardPage(guildId, offset, PAGE_SIZE),
    getUserRank(guildId, viewerDiscordId),
  ]);

  const lines = rows.map((u, i) => {
    const absRank = offset + i + 1;
    return T.economy.ranking.line(absRank, escapeMd(u.username), u.money, u.discordId === viewerDiscordId);
  });

  const container = new ContainerBuilder()
    .setAccentColor(COLOR_PRIMARY)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(T.economy.ranking.header))
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join("\n")))
    .addActionRowComponents(buildNavRow(clamped, totalPages));

  if (viewerRank !== null && viewerRank <= TOP_RANK_LIMIT) {
    container
      .addSeparatorComponents(
        new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small),
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(T.economy.ranking.topMessage(viewerRank)),
      );
  }

  return container;
}

function buildNavRow(current: number, totalPages: number): ActionRowBuilder<ButtonBuilder> {
  const atStart = current <= 1;
  const atEnd   = current >= totalPages;
  // Slot-suffixed customIds keep disabled nav buttons unique when both point
  // at the same page (e.g. first/prev on page 1).
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${RANKING_BUTTON_PREFIX}1:first`)
      .setEmoji("⏮️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atStart),
    new ButtonBuilder()
      .setCustomId(`${RANKING_BUTTON_PREFIX}${Math.max(1, current - 1)}:prev`)
      .setEmoji("◀️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atStart),
    new ButtonBuilder()
      .setCustomId(`${RANKING_BUTTON_PREFIX}noop`)
      .setLabel(`${current} / ${totalPages}`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`${RANKING_BUTTON_PREFIX}${Math.min(totalPages, current + 1)}:next`)
      .setEmoji("▶️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atEnd),
    new ButtonBuilder()
      .setCustomId(`${RANKING_BUTTON_PREFIX}${totalPages}:last`)
      .setEmoji("⏭️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atEnd),
  );
}

export async function handleRankingButton(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.guildId) {
    await interaction.reply({
      flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
      components: [buildErrorContainer(T.economy.common.guildOnlyShort)],
    });
    return;
  }
  const target = interaction.customId.slice(RANKING_BUTTON_PREFIX.length);
  if (target === "noop") { await interaction.deferUpdate(); return; }
  const page = parseInt(target.split(":")[0], 10);
  if (!Number.isFinite(page)) {
    await interaction.reply({
      flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
      components: [buildErrorContainer(T.economy.ranking.invalidPage)],
    });
    return;
  }
  const rendered = await renderPage(interaction.guildId, interaction.user.id, page);
  // Clearing `embeds` lets ranking messages sent before the Components V2
  // layout be converted when their buttons are pressed.
  await interaction.update({
    flags:      MessageFlags.IsComponentsV2,
    embeds:     [],
    components: [rendered ?? buildErrorContainer(T.economy.ranking.noMoreUsers)],
  });
}

export const topLevelCommand: TopLevelCommand = {
  data: new SlashCommandBuilder()
    .setName("ranking")
    .setDescription(T.economy.ranking.description),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(T.economy.common.guildOnly)],
      });
      return;
    }

    const rendered = await renderPage(interaction.guildId, interaction.user.id, 1);
    if (!rendered) {
      await interaction.reply({
        flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        components: [buildErrorContainer(T.economy.ranking.emptyGuild)],
      });
      return;
    }

    await interaction.reply({
      flags:      MessageFlags.IsComponentsV2,
      components: [rendered],
    });
  },
};
