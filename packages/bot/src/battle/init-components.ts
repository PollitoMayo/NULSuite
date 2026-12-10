import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  MessageFlags,
  ModalSubmitInteraction,
  StringSelectMenuBuilder,
  StringSelectMenuInteraction,
} from "discord.js";
import {
  ACTIVE_MARKER,
  DEFAULT_SIDE_A_LABEL,
  DEFAULT_SIDE_B_LABEL,
  INIT_MODAL_LABEL_A,
  INIT_MODAL_LABEL_B,
  MAX_TIEBREAK_ATTEMPTS,
  SIDE_A,
  SIDE_B,
  type Side,
} from "./constants.js";
import { buildEmptyBattleEmbed, isBattleChannel } from "./embed.js";
import { renderBattleEmbed } from "./render.js";
import { buildTurnActionRow } from "./turn-buttons.js";
import { loadArchetypeSpdMap, loadCharacters, displayNameOf, getMaxHp } from "./data.js";
import { rollD20 } from "./dice.js";
import {
  addParticipant,
  createBattle,
  createBattleRound,
  getBattleByMessage,
  getParticipant,
  labelsOf,
  listParticipants,
  moveParticipantSide,
  removeParticipant,
  setActiveParticipant,
  setBattleRound,
  setBattleStatus,
  updateParticipantInitiative,
} from "../db/battles.js";

export const INIT_SIDE_BUTTON_PREFIX = "battle:init:side:";   // battle:init:side:A | B
export const INIT_CHAR_SELECT_PREFIX = "battle:init:char:";   // battle:init:char:A:<starterMessageId>
export const INIT_START_BUTTON_ID    = "battle:init:start";

export function buildInitButtons(labelA: string, labelB: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${INIT_SIDE_BUTTON_PREFIX}${SIDE_A}`)
      .setLabel(labelA.slice(0, 80))
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`${INIT_SIDE_BUTTON_PREFIX}${SIDE_B}`)
      .setLabel(labelB.slice(0, 80))
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(INIT_START_BUTTON_ID)
      .setLabel("Comenzar")
      .setStyle(ButtonStyle.Success),
  );
}

// Strip chars that would break our description regex or field-name helper.
function sanitizeLabel(s: string): string {
  return s.replace(/[*\n\r|]/g, "").trim();
}

export async function handleInitModalSubmit(interaction: ModalSubmitInteraction): Promise<void> {
  const channel = interaction.channel;
  if (!isBattleChannel(channel)) {
    await interaction.reply({
      content: "Canal inválido para iniciar batalla.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const rawA   = interaction.fields.getTextInputValue(INIT_MODAL_LABEL_A);
  const rawB   = interaction.fields.getTextInputValue(INIT_MODAL_LABEL_B);
  const labelA = sanitizeLabel(rawA) || DEFAULT_SIDE_A_LABEL;
  const labelB = sanitizeLabel(rawB) || DEFAULT_SIDE_B_LABEL;

  const message = await channel.send({
    content: `⚔️ **Batalla iniciada.** ¿Quién se une? **${labelA}** vs **${labelB}**`,
    embeds:  [buildEmptyBattleEmbed(labelA, labelB)],
    components: [buildInitButtons(labelA, labelB)],
  });

  await createBattle({
    guildId:          interaction.guildId,
    channelId:        channel.id,
    starterMessageId: message.id,
    sides: [
      { side: "A", name: labelA },
      { side: "B", name: labelB },
    ],
  });

  await interaction.reply({
    content: `Post de batalla creado — **${labelA}** vs **${labelB}**.`,
    flags:   MessageFlags.Ephemeral,
  });
}

export async function handleInitSideButton(interaction: ButtonInteraction): Promise<void> {
  const side = interaction.customId.slice(INIT_SIDE_BUTTON_PREFIX.length) as Side;
  if (side !== SIDE_A && side !== SIDE_B) {
    await interaction.reply({ content: "Botón inválido.", flags: MessageFlags.Ephemeral });
    return;
  }

  // Ack the button first — loading characters from Sheets can cross the 3s
  // Discord deadline for a plain reply.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const starterMessageId = interaction.message.id;
  const battle = await getBattleByMessage(interaction.channelId ?? "", starterMessageId);
  const labels = battle ? labelsOf(battle) : { a: DEFAULT_SIDE_A_LABEL, b: DEFAULT_SIDE_B_LABEL };
  const sideLabel = side === SIDE_A ? labels.a : labels.b;

  const chars = await loadCharacters();
  if (chars.length === 0) {
    await interaction.editReply({ content: "No hay personajes disponibles." });
    return;
  }

  const options = chars.slice(0, 25).map((c) => ({
    label: displayNameOf(c).slice(0, 100),
    value: c.id,
  }));

  const customId = `${INIT_CHAR_SELECT_PREFIX}${side}:${starterMessageId}`;
  const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(customId)
      .setPlaceholder(`Elige tu personaje para ${sideLabel}`.slice(0, 150))
      .addOptions(options),
  );

  await interaction.editReply({
    content:    `Elige con qué personaje te unes a **${sideLabel}**:`,
    components: [row],
  });
}

export async function handleInitCharSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  const rest = interaction.customId.slice(INIT_CHAR_SELECT_PREFIX.length);
  const [sideStr, starterMessageId] = rest.split(":");
  const side = sideStr as Side;
  if ((side !== SIDE_A && side !== SIDE_B) || !starterMessageId) {
    await interaction.update({ content: "Selección inválida.", components: [] });
    return;
  }

  // Ack the interaction immediately — the work below (Sheets + DB + edit)
  // routinely crosses the 3s Discord deadline.
  await interaction.deferUpdate();

  const characterId = interaction.values[0];
  const chars = await loadCharacters();
  const character = chars.find((c) => c.id === characterId);
  if (!character) {
    await interaction.editReply({ content: "Personaje no encontrado.", components: [] });
    return;
  }

  const channel = interaction.channel;
  if (!channel || !("messages" in channel)) {
    await interaction.editReply({ content: "Canal inválido.", components: [] });
    return;
  }
  const starter = await channel.messages.fetch(starterMessageId).catch(() => null);
  if (!starter) {
    await interaction.editReply({ content: "No se pudo encontrar el mensaje de batalla.", components: [] });
    return;
  }

  const battle = await getBattleByMessage(channel.id, starterMessageId);
  if (!battle) {
    await interaction.editReply({
      content: "Esta batalla no está registrada en la DB. Crea una nueva con `/nul battle init`.",
      components: [],
    });
    return;
  }

  const label      = displayNameOf(character);
  const labels     = labelsOf(battle);
  const sideLabel  = side === SIDE_A ? labels.a : labels.b;

  const existing = await getParticipant(battle.id, interaction.user.id, character.id);

  let ackContent: string;
  if (existing) {
    if (existing.side === side) {
      await removeParticipant(existing.id);
      ackContent = `Sacaste a **${label}** de **${sideLabel}**.`;
    } else {
      await moveParticipantSide(existing.id, side);
      const oldLabel = existing.side === SIDE_A ? labels.a : labels.b;
      ackContent = `Moviste a **${label}** de **${oldLabel}** a **${sideLabel}**.`;
    }
  } else {
    const maxHp = await getMaxHp(character.archetype);
    await addParticipant({
      battleId:    battle.id,
      userId:      interaction.user.id,
      characterId: character.id,
      displayName: label,
      side,
      hp:          maxHp,
      maxHp,
    });
    ackContent = `Te uniste a **${sideLabel}** con **${label}** (${maxHp}/${maxHp} HP).`;
  }

  const participants = await listParticipants(battle.id);
  await starter.edit({ embeds: [renderBattleEmbed(battle, participants)] });

  await interaction.editReply({ content: ackContent, components: [] });
}

export async function handleInitStartButton(interaction: ButtonInteraction): Promise<void> {
  const channel = interaction.channel;
  if (!isBattleChannel(channel)) {
    await interaction.reply({ content: "Canal inválido.", flags: MessageFlags.Ephemeral });
    return;
  }
  const starter = interaction.message;
  const battle  = await getBattleByMessage(channel.id, starter.id);
  if (!battle) {
    await interaction.reply({ content: "Esta batalla no está registrada en la DB.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (battle.status !== "SETUP") {
    await interaction.reply({ content: "La batalla ya comenzó.", flags: MessageFlags.Ephemeral });
    return;
  }

  const participants = await listParticipants(battle.id);
  const alive = participants.filter((p) => p.status === "ACTIVE");
  if (alive.length < 2) {
    await interaction.reply({
      content: "Se necesitan al menos 2 participantes para comenzar.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferUpdate();

  const [chars, spdMap] = await Promise.all([loadCharacters(), loadArchetypeSpdMap()]);
  const charById = new Map(chars.map((c) => [c.id, c]));

  type RollEntry = { participantId: string; spd: number; initiative: number };
  const entries: RollEntry[] = alive.map((p) => {
    const char = charById.get(p.characterId);
    const spd  = char ? (spdMap.get(char.archetype.toLowerCase()) ?? 0) : 0;
    return { participantId: p.id, spd, initiative: rollD20() + spd };
  });

  // Silent tie-break: reroll each tied group until every value is unique.
  for (let attempt = 0; attempt < MAX_TIEBREAK_ATTEMPTS; attempt++) {
    const byValue = new Map<number, number[]>();
    entries.forEach((e, i) => {
      const bucket = byValue.get(e.initiative) ?? [];
      bucket.push(i);
      byValue.set(e.initiative, bucket);
    });
    const ties = [...byValue.values()].filter((idxs) => idxs.length > 1);
    if (ties.length === 0) break;
    for (const idxs of ties) {
      for (const i of idxs) {
        entries[i] = { ...entries[i], initiative: rollD20() + entries[i].spd };
      }
    }
  }

  entries.sort((a, b) => b.initiative - a.initiative);

  for (const e of entries) {
    await updateParticipantInitiative(e.participantId, e.initiative);
  }
  await setActiveParticipant(battle.id, entries[0].participantId);
  await setBattleRound(battle.id, 1);
  await setBattleStatus(battle.id, "ACTIVE");
  await createBattleRound(battle.id, 1);

  const freshBattle   = await getBattleByMessage(channel.id, starter.id);
  const freshParticipants = await listParticipants(battle.id);
  if (!freshBattle) return;
  const labels = labelsOf(freshBattle);

  await starter.edit({
    content:    `⚔️ **Batalla en curso** — **${labels.a}** vs **${labels.b}**`,
    embeds:     [renderBattleEmbed(freshBattle, freshParticipants)],
    components: [],
  });

  const orderedList = [...freshParticipants]
    .filter((p) => p.initiative !== null)
    .sort((a, b) => (b.initiative ?? 0) - (a.initiative ?? 0))
    .map((p, i) => `${i + 1}. **${p.displayName}** — ${p.initiative}`)
    .join("\n");
  await channel.send({ content: `🎲 **Iniciativas listas:**\n${orderedList}` });

  const activeDb = freshParticipants.find((p) => p.id === freshBattle.currentParticipantId);
  if (activeDb) {
    await channel.send({
      content:    `▶️ **Ronda 1** — turno de <@${activeDb.userId}> **${activeDb.displayName}** ${ACTIVE_MARKER}`,
      components: [buildTurnActionRow(freshBattle.id)],
    });
  }
}
