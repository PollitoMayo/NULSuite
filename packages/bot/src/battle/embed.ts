import { EmbedBuilder, TextChannel, ThreadChannel, type Embed, type Message } from "discord.js";
import {
  EMBED_TITLE, EMPTY_HINT,
  ROUND_FIELD, WINNER_FIELD, WEATHER_FIELD, TERRAIN_FIELD, INIT_FIELD, PENDING_INIT_FIELD,
  DEFAULT_SIDE_A_LABEL, DEFAULT_SIDE_B_LABEL,
  parseSidesDescription, sidesDescription, participantsFieldName,
  WINNER_DRAW, type Side,
} from "./constants.js";
import { getRound, getInitiativeField, getPendingInitField } from "./field.js";
import { buildParticipantSideFields } from "./participant.js";

export function buildEmptyBattleEmbed(labelA?: string, labelB?: string): EmbedBuilder {
  const a = labelA ?? DEFAULT_SIDE_A_LABEL;
  const b = labelB ?? DEFAULT_SIDE_B_LABEL;
  const builder = new EmbedBuilder()
    .setTitle(EMBED_TITLE)
    .setColor("#ed4245")
    .addFields(
      { name: ROUND_FIELD,                value: "0",       inline: true },
      { name: participantsFieldName(a),   value: EMPTY_HINT },
      { name: participantsFieldName(b),   value: EMPTY_HINT },
    );
  // Only encode labels in the description when the caller provided custom
  // names. Battles started by legacy flows (no labels) stay without a
  // description so their field names match the old constants exactly.
  if (labelA !== undefined && labelB !== undefined) {
    builder.setDescription(sidesDescription(a, b));
  }
  return builder;
}

export function getWinnerLabel(winner: Side | typeof WINNER_DRAW): string {
  if (winner === WINNER_DRAW) return "🤝 Empate";
  return `🏆 Lado ${winner}`;
}

export function rebuildEmbed(
  embed: Embed,
  newLines: string[],
  opts?: {
    round?:      number;
    initiative?: string | null;
    pending?:    string | null;
    winner?:     Side | typeof WINNER_DRAW | null;
    weather?:    string | null;
    terrain?:    string | null;
  },
): EmbedBuilder {
  const nextRound = opts?.round ?? getRound(embed);
  const initValue =
    opts?.initiative !== undefined ? opts.initiative : (getInitiativeField(embed) ?? null);
  const pendingValue =
    opts?.pending !== undefined ? opts.pending : (getPendingInitField(embed) ?? null);
  const weatherValue =
    opts?.weather !== undefined ? opts.weather : (embed.fields.find((f) => f.name === WEATHER_FIELD)?.value ?? null);
  const terrainValue =
    opts?.terrain !== undefined ? opts.terrain : (embed.fields.find((f) => f.name === TERRAIN_FIELD)?.value ?? null);
  const existingWinner = embed.fields.find((f) => f.name === WINNER_FIELD)?.value;
  const winnerValue =
    opts?.winner !== undefined
      ? (opts.winner === null ? null : getWinnerLabel(opts.winner))
      : (existingWinner ?? null);

  const fields: { name: string; value: string; inline?: boolean }[] = [
    { name: ROUND_FIELD, value: String(nextRound), inline: true },
  ];
  if (winnerValue) {
    fields.push({ name: WINNER_FIELD, value: winnerValue, inline: true });
  }
  if (weatherValue && weatherValue.trim().length > 0) {
    fields.push({ name: WEATHER_FIELD, value: weatherValue, inline: true });
  }
  if (terrainValue && terrainValue.trim().length > 0) {
    fields.push({ name: TERRAIN_FIELD, value: terrainValue, inline: true });
  }
  if (initValue && initValue.trim().length > 0) {
    fields.push({ name: INIT_FIELD, value: initValue });
  }
  if (pendingValue && pendingValue.trim().length > 0) {
    fields.push({ name: PENDING_INIT_FIELD, value: pendingValue });
  }
  const labels = parseSidesDescription(embed.description);
  const parts = buildParticipantSideFields(newLines);
  fields.push({ name: participantsFieldName(labels.a), value: parts.a });
  fields.push({ name: participantsFieldName(labels.b), value: parts.b });
  if (parts.orphans.length > 0) {
    fields.push({ name: "Sin lado", value: parts.orphans.join("\n") });
  }

  const builder = EmbedBuilder.from(embed).setFields(...fields);
  if (winnerValue) builder.setColor("#3ba55c");
  return builder;
}

/** Channels where a battle can live: a guild text channel or a thread. */
export type BattleChannel = TextChannel | ThreadChannel;

export function isBattleChannel(channel: unknown): channel is BattleChannel {
  return channel instanceof TextChannel || channel instanceof ThreadChannel;
}

export async function findBattleStarterMessage(
  channel: BattleChannel,
  botId: string,
): Promise<Message | null> {
  const pinned = await channel.messages.fetchPinned().catch(() => null);
  if (pinned) {
    const hit = pinned.find(
      (m) => m.author.id === botId && m.embeds.some((e) => e.title === EMBED_TITLE)
    );
    if (hit) return hit;
  }
  // Fallback for `thread=false` battles (not pinned): scan the most recent 100
  // messages in the channel. Very active channels may need `thread=true`.
  const msgs = await channel.messages.fetch({ limit: 100 }).catch(() => null);
  if (!msgs) return null;
  const sorted = Array.from(msgs.values()).sort((a, b) => a.createdTimestamp - b.createdTimestamp);
  return sorted.find(
    (m) => m.author.id === botId && m.embeds.some((e) => e.title === EMBED_TITLE)
  ) ?? null;
}
