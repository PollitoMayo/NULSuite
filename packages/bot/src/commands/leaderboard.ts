import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandSubcommandBuilder,
} from "discord.js";
import { Command } from "../types/Command.js";
import { getLeaderboardPage } from "../services/economy.js";

export const LEADERBOARD_BUTTON_PREFIX = "economy-lb:";

const PAGE_SIZE = 10;
const MEDALS    = ["🥇", "🥈", "🥉"];

type RenderedPage = {
  embed:      EmbedBuilder;
  components: ActionRowBuilder<ButtonBuilder>[];
};

async function renderPage(guildId: string, page: number): Promise<RenderedPage | null> {
  // Peek at total first so the user can't request a page past the end.
  const { total } = await getLeaderboardPage(guildId, 0, 1);
  if (!total) return null;

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const clamped    = Math.min(Math.max(1, Math.floor(page)), totalPages);
  const offset     = (clamped - 1) * PAGE_SIZE;
  const { rows }   = await getLeaderboardPage(guildId, offset, PAGE_SIZE);

  const lines = rows.map((u, i) => {
    const absRank = offset + i + 1;
    const prefix  = MEDALS[absRank - 1] ?? `**${absRank}.**`;
    return `${prefix} <@${u.discordId}> — **${u.money}** 🪙`;
  });

  const embed = new EmbedBuilder()
    .setColor(0xfaa61a)
    .setTitle("🏆 Leaderboard")
    .setDescription(lines.join("\n"))
    .setFooter({ text: `Página ${clamped} / ${totalPages} · ${total} usuario${total === 1 ? "" : "s"}` });

  return { embed, components: [buildNavRow(clamped, totalPages)] };
}

function buildNavRow(current: number, totalPages: number): ActionRowBuilder<ButtonBuilder> {
  const atStart = current <= 1;
  const atEnd   = current >= totalPages;
  const row = new ActionRowBuilder<ButtonBuilder>();
  row.addComponents(
    new ButtonBuilder()
      .setCustomId(`${LEADERBOARD_BUTTON_PREFIX}1`)
      .setEmoji("⏮️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atStart),
    new ButtonBuilder()
      .setCustomId(`${LEADERBOARD_BUTTON_PREFIX}${Math.max(1, current - 1)}`)
      .setEmoji("◀️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atStart),
    new ButtonBuilder()
      .setCustomId(`${LEADERBOARD_BUTTON_PREFIX}noop`)
      .setLabel(`${current} / ${totalPages}`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`${LEADERBOARD_BUTTON_PREFIX}${Math.min(totalPages, current + 1)}`)
      .setEmoji("▶️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atEnd),
    new ButtonBuilder()
      .setCustomId(`${LEADERBOARD_BUTTON_PREFIX}${totalPages}`)
      .setEmoji("⏭️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atEnd),
  );
  return row;
}

export async function handleLeaderboardButton(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.guildId) {
    await interaction.reply({ content: "Solo funciona en un servidor.", flags: MessageFlags.Ephemeral });
    return;
  }
  const target = interaction.customId.slice(LEADERBOARD_BUTTON_PREFIX.length);
  if (target === "noop") { await interaction.deferUpdate(); return; }
  const page = parseInt(target, 10);
  if (!Number.isFinite(page)) {
    await interaction.reply({ content: "Página inválida.", flags: MessageFlags.Ephemeral });
    return;
  }
  const rendered = await renderPage(interaction.guildId, page);
  if (!rendered) {
    await interaction.update({ content: "Ya no hay usuarios con monedas.", embeds: [], components: [] });
    return;
  }
  await interaction.update({ embeds: [rendered.embed], components: rendered.components });
}

export const command: Command = {
  data: new SlashCommandSubcommandBuilder()
    .setName("leaderboard")
    .setDescription("Muestra el ranking de usuarios por dinero"),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({ content: "Este comando solo funciona en un servidor.", flags: MessageFlags.Ephemeral });
      return;
    }

    const rendered = await renderPage(interaction.guildId, 1);
    if (!rendered) {
      await interaction.reply({
        content: "Aún no hay nadie con monedas en este servidor.",
        flags:   MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.reply({ embeds: [rendered.embed], components: rendered.components });
  },
};
