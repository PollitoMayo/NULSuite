import {
  ActionRowBuilder,
  AutocompleteInteraction,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChannelType,
  ChatInputCommandInteraction,
  Embed,
  EmbedBuilder,
  MessageFlags,
  Message,
  SlashCommandStringOption,
  SlashCommandSubcommandBuilder,
  SlashCommandSubcommandGroupBuilder,
  TextChannel,
  ThreadAutoArchiveDuration,
  ThreadChannel,
} from "discord.js";
import { parseArchetypeData } from "@nul/shared";
import type { CommandGroup } from "../types/Command.js";
import { getSheetData } from "../services/sheets.js";

const DEFAULT_THREAD_NAME = "Batalla";
const EMBED_TITLE         = "⚔️ Batalla";
const INFO_EMBED_TITLE    = "📖 Cómo se juega";
const EMPTY_HINT          = "— sin participantes —";
const FORMAT_HINT         = "`[Usuario] Personaje(HP/HP) — Efectos`";
const ROUND_FIELD         = "Ronda";
const PARTICIPANTS_FIELD  = "Participantes";
const INIT_FIELD          = "Iniciativa";
const PENDING_INIT_FIELD  = "Iniciativa pendiente";
const ESCAPED_MARKER      = "[Escapó]";
const ACTIVE_MARKER       = "[*]";
const PARTICIPANT_LINE_RE      = /^\[<@!?(\d+)>\]\s+\*\*(.+?)\*\*\(/;
// Groups: 1=userId, 2=name, 3=currentHp, 4=maxHp, 5=characterId (optional)
const PARTICIPANT_LINE_HP_RE   = /^\[<@!?(\d+)>\]\s+\*\*(.+?)\*\*\((-?\d+)\/(-?\d+)\)(?:\s+\[#([^\]\s]+)\])?/;
const INIT_LINE_ROLLING_RE     = /^\[<@!?(\d+)>\]\s+\*\*(.+?)\*\*\s+—\s+(-?\d+)$/;
const INIT_LINE_FINAL_RE       = /^(\d+)\.\s+(?:\[\*\]\s+)?\[<@!?(\d+)>\]\s+\*\*(.+?)\*\*\s+—\s+(-?\d+)$/;
const ESCAPE_ROLL_TARGET       = 15;
const ESCAPE_BUTTON_TIMEOUT    = 5 * 60 * 1000;
const ESCAPE_POST_BUTTON_ID    = "battle:escape:post";
const INIT_BUTTON_TIMEOUT      = 5 * 60 * 1000;
const INIT_POST_BUTTON_ID      = "battle:initiative:post";
const MAX_TIEBREAK_ATTEMPTS    = 50;

interface CharacterLite {
  id:        string;
  name:      string;
  superName: string;
  discord:   string;
  archetype: string;
}

function displayNameOf(c: CharacterLite): string {
  return c.superName || c.name;
}

function rv(row: Record<string, unknown>, key: string): string {
  const found = Object.keys(row).find((k) => k.toLowerCase() === key.toLowerCase());
  const v = found ? row[found] : "";
  if (!v || typeof v === "object") return "";
  return String(v);
}

async function loadCharacters(): Promise<CharacterLite[]> {
  const sheet = await getSheetData("CHARACTERS");
  return sheet.rows
    .map((row) => ({
      id:        rv(row as Record<string, unknown>, "id"),
      name:      rv(row as Record<string, unknown>, "name"),
      superName: rv(row as Record<string, unknown>, "supername"),
      discord:   rv(row as Record<string, unknown>, "discord"),
      archetype: rv(row as Record<string, unknown>, "archetype"),
    }))
    .filter((c) => c.id && c.name);
}

async function findArchetypeRow(name: string): Promise<Record<string, unknown> | null> {
  if (!name) return null;
  const sheet = await getSheetData("ARCHETYPES");
  const row = sheet.rows.find(
    (r) => rv(r as Record<string, unknown>, "name").toLowerCase() === name.toLowerCase()
  );
  return (row as Record<string, unknown>) ?? null;
}

async function getMaxHp(archetypeName: string): Promise<number> {
  const row = await findArchetypeRow(archetypeName);
  if (!row) return 0;
  const n = parseInt(parseArchetypeData(row).hp, 10);
  return isNaN(n) ? 0 : n;
}

async function getSpd(archetypeName: string): Promise<number> {
  const row = await findArchetypeRow(archetypeName);
  if (!row) return 0;
  const n = parseInt(parseArchetypeData(row).spd, 10);
  return isNaN(n) ? 0 : n;
}

async function loadArchetypeSpdMap(): Promise<Map<string, number>> {
  const sheet = await getSheetData("ARCHETYPES");
  const map = new Map<string, number>();
  for (const row of sheet.rows) {
    const p = parseArchetypeData(row as Record<string, unknown>);
    if (!p.name) continue;
    const n = parseInt(p.spd, 10);
    map.set(p.name.toLowerCase(), isNaN(n) ? 0 : n);
  }
  return map;
}

function buildInfoEmbed(): EmbedBuilder {
  return new EmbedBuilder()
    .setTitle(INFO_EMBED_TITLE)
    .setColor("#4f545c")
    .setDescription("_Instrucciones pendientes. Se completarán durante el desarrollo del sistema._");
}

function buildEmptyBattleEmbed(): EmbedBuilder {
  return new EmbedBuilder()
    .setTitle(EMBED_TITLE)
    .setColor("#ed4245")
    .addFields(
      { name: ROUND_FIELD,        value: "0",                                    inline: true },
      { name: PARTICIPANTS_FIELD, value: `${EMPTY_HINT}\n\n${FORMAT_HINT}` },
    );
}

function getRound(embed: Embed | null | undefined): number {
  if (!embed) return 0;
  const field = embed.fields.find((f) => f.name === ROUND_FIELD);
  const n = parseInt(field?.value ?? "0", 10);
  return isNaN(n) ? 0 : n;
}

function getParticipantsField(embed: Embed | null | undefined): string | undefined {
  return embed?.fields.find((f) => f.name === PARTICIPANTS_FIELD)?.value;
}

function participantLine(
  discordId: string,
  name: string,
  hp: number,
  characterId: string,
  effects: string[] = [],
): string {
  const base = `[<@${discordId}>] **${name}**(${hp}/${hp})${characterId ? ` [#${characterId}]` : ""}`;
  return effects.length > 0 ? `${base} — ${effects.join(", ")}` : base;
}

function hasEscapedMarker(line: string): boolean {
  return line.trimEnd().endsWith(ESCAPED_MARKER);
}

function withEscapedMarker(line: string): string {
  return hasEscapedMarker(line) ? line : `${line.trimEnd()} ${ESCAPED_MARKER}`;
}

function extractParticipantLines(field: string | undefined): string[] {
  if (!field) return [];
  return field
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => PARTICIPANT_LINE_RE.test(l));
}

function rebuildParticipantsField(lines: string[]): string {
  if (lines.length === 0) return `${EMPTY_HINT}\n\n${FORMAT_HINT}`;
  return `${lines.join("\n")}\n\n${FORMAT_HINT}`;
}

interface InitEntry {
  userId:     string;
  name:       string;
  initiative: number;
}

function getInitiativeField(embed: Embed | null | undefined): string | undefined {
  return embed?.fields.find((f) => f.name === INIT_FIELD)?.value;
}

function getPendingInitField(embed: Embed | null | undefined): string | undefined {
  return embed?.fields.find((f) => f.name === PENDING_INIT_FIELD)?.value;
}

function keyOf(userId: string, name: string): string {
  return `${userId}:${name.toLowerCase()}`;
}

function extractAllInitiativeKeys(embed: Embed | null | undefined): Set<string> {
  const main    = extractInitEntries(getInitiativeField(embed));
  const pending = extractInitEntries(getPendingInitField(embed));
  return new Set([
    ...main.map((e) => keyOf(e.userId, e.name)),
    ...pending.map((e) => keyOf(e.userId, e.name)),
  ]);
}

function extractInitEntries(field: string | undefined): InitEntry[] {
  if (!field) return [];
  const out: InitEntry[] = [];
  for (const line of field.split("\n").map((l) => l.trim())) {
    const fin = line.match(INIT_LINE_FINAL_RE);
    if (fin) {
      out.push({ userId: fin[2], name: fin[3], initiative: parseInt(fin[4], 10) });
      continue;
    }
    const rol = line.match(INIT_LINE_ROLLING_RE);
    if (rol) {
      out.push({ userId: rol[1], name: rol[2], initiative: parseInt(rol[3], 10) });
    }
  }
  return out;
}

function buildInitiativeField(entries: InitEntry[], finalized: boolean, activeIndex = 0): string {
  const sorted = [...entries].sort((a, b) => b.initiative - a.initiative);
  return sorted.map((e, i) => {
    if (!finalized) return `[<@${e.userId}>] **${e.name}** — ${e.initiative}`;
    const active = i === activeIndex ? `${ACTIVE_MARKER} ` : "";
    return `${i + 1}. ${active}[<@${e.userId}>] **${e.name}** — ${e.initiative}`;
  }).join("\n");
}

function rebuildEmbed(
  embed: Embed,
  newLines: string[],
  opts?: { round?: number; initiative?: string | null; pending?: string | null },
): EmbedBuilder {
  const nextRound = opts?.round ?? getRound(embed);
  const initValue =
    opts?.initiative !== undefined ? opts.initiative : (getInitiativeField(embed) ?? null);
  const pendingValue =
    opts?.pending !== undefined ? opts.pending : (getPendingInitField(embed) ?? null);

  const fields: { name: string; value: string; inline?: boolean }[] = [
    { name: ROUND_FIELD, value: String(nextRound), inline: true },
  ];
  if (initValue && initValue.trim().length > 0) {
    fields.push({ name: INIT_FIELD, value: initValue });
  }
  if (pendingValue && pendingValue.trim().length > 0) {
    fields.push({ name: PENDING_INIT_FIELD, value: pendingValue });
  }
  fields.push({ name: PARTICIPANTS_FIELD, value: rebuildParticipantsField(newLines) });
  return EmbedBuilder.from(embed).setFields(...fields);
}

async function findBattleStarterMessage(
  thread: ThreadChannel,
  botId: string,
): Promise<Message | null> {
  // Pinned first — cheapest.
  const pinned = await thread.messages.fetchPinned().catch(() => null);
  if (pinned) {
    const hit = pinned.find(
      (m) => m.author.id === botId && m.embeds.some((e) => e.title === EMBED_TITLE)
    );
    if (hit) return hit;
  }
  // Fallback: scan the earliest 100 messages.
  const msgs = await thread.messages.fetch({ limit: 100 }).catch(() => null);
  if (!msgs) return null;
  const sorted = Array.from(msgs.values()).sort((a, b) => a.createdTimestamp - b.createdTimestamp);
  return sorted.find(
    (m) => m.author.id === botId && m.embeds.some((e) => e.title === EMBED_TITLE)
  ) ?? null;
}

// ---------- /nul battle start ----------
const start = {
  data: new SlashCommandSubcommandBuilder()
    .setName("start")
    .setDescription("Inicia un hilo de batalla. <name> será el nombre opcional del hilo")
    .addStringOption((option: SlashCommandStringOption) =>
      option
        .setName("name")
        .setDescription("Nombre opcional del hilo (por defecto: Batalla)")
        .setRequired(false)
    ),

  async execute(interaction: ChatInputCommandInteraction) {
    const channel = interaction.channel;
    if (!(channel instanceof TextChannel)) {
      await interaction.reply({
        content: "Este comando solo puede usarse en un canal de texto del servidor.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const threadName = interaction.options.getString("name")?.trim() || DEFAULT_THREAD_NAME;

    const thread = await channel.threads.create({
      name: threadName,
      autoArchiveDuration: ThreadAutoArchiveDuration.OneDay,
      type: ChannelType.PublicThread,
      reason: `Battle thread started by ${interaction.user.tag}`,
    });

    // 1) Info / instructions embed (static, placeholder for now).
    const info = await thread.send({ embeds: [buildInfoEmbed()] });
    await info.pin().catch(() => null);

    // 2) Live battle state embed — this is the "main" message every subcommand edits.
    const state = await thread.send({ embeds: [buildEmptyBattleEmbed()] });
    await state.pin().catch(() => null);

    await interaction.reply({
      content: `Hilo creado: ${thread.toString()}`,
      flags: MessageFlags.Ephemeral,
    });
  },
};

// ---------- /nul battle join ----------
const join = {
  data: new SlashCommandSubcommandBuilder()
    .setName("join")
    .setDescription("Únete a la batalla — debe ejecutarse dentro del hilo creado por /nul battle start")
    .addStringOption((option: SlashCommandStringOption) =>
      option
        .setName("character")
        .setDescription("Personaje con el que participarás")
        .setRequired(true)
        .setAutocomplete(true)
    ),

  async autocomplete(interaction: AutocompleteInteraction) {
    const focused = interaction.options.getFocused().toLowerCase();
    const chars = await loadCharacters();
    const matches = chars
      .filter((c) => {
        if (!focused) return true;
        return (
          c.name.toLowerCase().includes(focused) ||
          c.superName.toLowerCase().includes(focused)
        );
      })
      .slice(0, 25)
      .map((c) => ({ name: displayNameOf(c), value: c.id }));
    await interaction.respond(matches);
  },

  async execute(interaction: ChatInputCommandInteraction) {
    const channel = interaction.channel;
    if (!(channel instanceof ThreadChannel)) {
      await interaction.reply({
        content: "Este comando solo puede usarse dentro de un hilo de batalla.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const botId = interaction.client.user?.id;
    if (!botId) {
      await interaction.reply({ content: "Bot no inicializado.", flags: MessageFlags.Ephemeral });
      return;
    }

    const starter = await findBattleStarterMessage(channel, botId);
    if (!starter) {
      await interaction.reply({
        content: "Este hilo no parece ser una batalla (no se encontró el mensaje de inicio).",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const characterId = interaction.options.getString("character", true);
    const chars = await loadCharacters();
    const character = chars.find((c) => c.id === characterId);
    if (!character) {
      await interaction.reply({
        content: "Personaje no encontrado.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const label = displayNameOf(character);
    const embed = starter.embeds[0];
    if (!embed) {
      await interaction.reply({ content: "Embed de batalla no encontrado.", flags: MessageFlags.Ephemeral });
      return;
    }
    const existing = extractParticipantLines(getParticipantsField(embed));

    const already = existing.some((line) => {
      const m = line.match(PARTICIPANT_LINE_RE);
      return m && m[1] === interaction.user.id && m[2].toLowerCase() === label.toLowerCase();
    });
    if (already) {
      await interaction.reply({
        content: `Ya estás en la batalla con **${label}**.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const maxHp = await getMaxHp(character.archetype);
    const newLine = participantLine(interaction.user.id, label, maxHp, character.id);
    const nextLines = [...existing, newLine];

    await starter.edit({ embeds: [rebuildEmbed(embed, nextLines)] });

    await interaction.reply({
      content: `Te uniste a la batalla con **${label}** (${maxHp}/${maxHp} HP).`,
      flags: MessageFlags.Ephemeral,
    });
  },
};

// ---------- /nul battle leave ----------
const leave = {
  data: new SlashCommandSubcommandBuilder()
    .setName("leave")
    .setDescription("Sal de la batalla — sólo personajes que aún no hayan tirado iniciativa")
    .addStringOption((option: SlashCommandStringOption) =>
      option
        .setName("character")
        .setDescription("Personaje a retirar (omite para quitar todos los tuyos elegibles)")
        .setRequired(false)
        .setAutocomplete(true)
    ),

  async autocomplete(interaction: AutocompleteInteraction) {
    const channel = interaction.channel;
    const botId   = interaction.client.user?.id;
    if (!(channel instanceof ThreadChannel) || !botId) {
      await interaction.respond([]);
      return;
    }
    const starter = await findBattleStarterMessage(channel, botId);
    if (!starter) {
      await interaction.respond([]);
      return;
    }
    const embed   = starter.embeds[0];
    const lines   = extractParticipantLines(getParticipantsField(embed));
    const rolled  = extractAllInitiativeKeys(embed);
    const focused = interaction.options.getFocused().toLowerCase();

    const myNames: string[] = [];
    for (const line of lines) {
      const m = line.match(PARTICIPANT_LINE_RE);
      if (!m || m[1] !== interaction.user.id) continue;
      if (rolled.has(keyOf(m[1], m[2]))) continue;
      myNames.push(m[2]);
    }

    const matches = myNames
      .filter((n) => !focused || n.toLowerCase().includes(focused))
      .slice(0, 25)
      .map((n) => ({ name: n, value: n }));
    await interaction.respond(matches);
  },

  async execute(interaction: ChatInputCommandInteraction) {
    const channel = interaction.channel;
    if (!(channel instanceof ThreadChannel)) {
      await interaction.reply({
        content: "Este comando solo puede usarse dentro de un hilo de batalla.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const botId = interaction.client.user?.id;
    if (!botId) {
      await interaction.reply({ content: "Bot no inicializado.", flags: MessageFlags.Ephemeral });
      return;
    }

    const starter = await findBattleStarterMessage(channel, botId);
    if (!starter) {
      await interaction.reply({
        content: "Este hilo no parece ser una batalla (no se encontró el mensaje de inicio).",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const embed = starter.embeds[0];
    if (!embed) {
      await interaction.reply({ content: "Embed de batalla no encontrado.", flags: MessageFlags.Ephemeral });
      return;
    }

    const existing = extractParticipantLines(getParticipantsField(embed));
    const entries  = extractInitEntries(getInitiativeField(embed));
    const rolled   = extractAllInitiativeKeys(embed);

    const target = interaction.options.getString("character")?.trim() || null;
    const targetLower = target?.toLowerCase();

    const kept: string[]    = [];
    const removed: string[] = [];
    const blocked: string[] = []; // matched target(s) but already rolled initiative (main or pending)
    for (const line of existing) {
      const p = parseParticipantLine(line);
      if (!p) { kept.push(line); continue; }
      const mine          = p.userId === interaction.user.id;
      const matchesTarget = targetLower ? mine && p.name.toLowerCase() === targetLower : mine;
      if (!matchesTarget) { kept.push(line); continue; }
      if (rolled.has(keyOf(p.userId, p.name))) {
        blocked.push(p.name);
        kept.push(line);
      } else {
        removed.push(p.name);
      }
    }

    if (removed.length === 0) {
      let msg: string;
      if (target) {
        msg = blocked.length > 0
          ? `**${target}** ya tiró iniciativa — no puede salir. Usa \`/escape\` si llega a 0 HP.`
          : `No tienes a **${target}** en esta batalla.`;
      } else {
        msg = blocked.length > 0
          ? `Todos tus personajes ya tiraron iniciativa — no puedes salir. Usa \`/escape\` cuando alguno llegue a 0 HP.`
          : `No tienes personajes en esta batalla.`;
      }
      await interaction.reply({ content: msg, flags: MessageFlags.Ephemeral });
      return;
    }

    await starter.edit({ embeds: [rebuildEmbed(embed, kept)] });

    let msg = removed.length === 1
      ? `Saliste de la batalla con **${removed[0]}**.`
      : `Saliste de la batalla (${removed.length} personajes: ${removed.map((n) => `**${n}**`).join(", ")}).`;
    if (blocked.length > 0) {
      msg += ` ${blocked.map((n) => `**${n}**`).join(", ")} se ${blocked.length === 1 ? "queda" : "quedan"} — ya tiró${blocked.length === 1 ? "" : "aron"} iniciativa.`;
    }
    await interaction.reply({ content: msg, flags: MessageFlags.Ephemeral });

    // Only auto-finalize while we're still in the setup phase (round 0).
    // Once the battle has started, this leave is for a late-joined character
    // who never rolled — no finalization needed.
    if (getRound(embed) === 0 && isInitiativeComplete(kept, entries)) {
      // Re-fetch the message so we edit the latest state (rebuildEmbed edit above may race).
      const fresh    = await starter.fetch().catch(() => starter);
      const freshEmb = fresh.embeds[0];
      if (freshEmb) {
        await finalizeInitiative(channel, fresh, freshEmb, kept, entries);
      }
    }
  },
};

// ---------- /nul battle escape ----------
interface ParticipantParsed {
  userId:      string;
  name:        string;
  currentHp:   number;
  maxHp:       number;
  characterId: string | null;
  raw:         string;
}

function parseParticipantLine(line: string): ParticipantParsed | null {
  const m = line.match(PARTICIPANT_LINE_HP_RE);
  if (!m) return null;
  return {
    userId:      m[1],
    name:        m[2],
    currentHp:   parseInt(m[3], 10),
    maxHp:       parseInt(m[4], 10),
    characterId: m[5] ?? null,
    raw:         line,
  };
}

function rollD20(): number {
  return Math.floor(Math.random() * 20) + 1;
}

/**
 * True when every non-escaped participant has an initiative entry AND there
 * are at least two participants — a battle needs opponents to begin.
 */
function isInitiativeComplete(participantLines: string[], entries: InitEntry[]): boolean {
  const pendingKeys = new Set(
    participantLines
      .filter((l) => !hasEscapedMarker(l))
      .map((l) => parseParticipantLine(l))
      .filter((p): p is ParticipantParsed => !!p)
      .map((p) => `${p.userId}:${p.name.toLowerCase()}`),
  );
  if (pendingKeys.size < 2) return false;
  const rolledKeys = new Set(entries.map((e) => `${e.userId}:${e.name.toLowerCase()}`));
  return [...pendingKeys].every((k) => rolledKeys.has(k));
}

/**
 * Runs the tie-break loop, rewrites the Iniciativa field in finalized form,
 * advances Ronda to 1, and posts the "battle started" announcement to the thread.
 * Assumes the caller has already confirmed completeness via isInitiativeComplete.
 */
async function finalizeInitiative(
  channel: ThreadChannel,
  starter: Message,
  freshEmb: Embed,
  freshParticipants: string[],
  entries: InitEntry[],
): Promise<void> {
  const chars  = await loadCharacters();
  const spdMap = await loadArchetypeSpdMap();

  const charById   = new Map(chars.map((c) => [c.id, c]));
  const charByName = new Map(chars.map((c) => [displayNameOf(c).toLowerCase(), c]));
  const lineIdByKey = new Map<string, string | null>();
  for (const line of freshParticipants) {
    const p = parseParticipantLine(line);
    if (!p) continue;
    lineIdByKey.set(`${p.userId}:${p.name.toLowerCase()}`, p.characterId);
  }
  const spdFor = (e: InitEntry): number => {
    const key = `${e.userId}:${e.name.toLowerCase()}`;
    const id  = lineIdByKey.get(key);
    const c   = id ? charById.get(id) : charByName.get(e.name.toLowerCase());
    return c ? (spdMap.get(c.archetype.toLowerCase()) ?? 0) : 0;
  };

  const working: InitEntry[] = entries.map((e) => ({ ...e }));
  const rerollLog: string[]  = [];

  for (let attempt = 0; attempt < MAX_TIEBREAK_ATTEMPTS; attempt++) {
    const byValue = new Map<number, number[]>();
    working.forEach((e, i) => {
      const arr = byValue.get(e.initiative) ?? [];
      arr.push(i);
      byValue.set(e.initiative, arr);
    });
    const tieGroups = [...byValue.entries()].filter(([, idxs]) => idxs.length > 1);
    if (tieGroups.length === 0) break;

    for (const [oldValue, idxs] of tieGroups) {
      const rerolls: string[] = [];
      for (const i of idxs) {
        const e   = working[i];
        const spd = spdFor(e);
        const r   = rollD20();
        const t   = r + spd;
        rerolls.push(`**${e.name}** [${r}]🎲+${spd}=${t}`);
        working[i] = { ...e, initiative: t };
      }
      rerollLog.push(`Empate en **${oldValue}** → ${rerolls.join(" · ")}`);
    }
  }

  const finalized = [...working].sort((a, b) => b.initiative - a.initiative);
  const initValue = buildInitiativeField(finalized, true, 0);
  await starter.edit({
    embeds: [rebuildEmbed(freshEmb, freshParticipants, { round: 1, initiative: initValue })],
  });

  const summary = finalized.map((e, i) => `${i + 1}. **${e.name}** (${e.initiative})`).join(" · ");
  const tieNote = rerollLog.length > 0 ? `\n⚖️ ${rerollLog.join("\n⚖️ ")}` : "";
  const active  = finalized[0];
  await channel.send({
    content: `✅ Iniciativa lista. ${summary}${tieNote}\n\n▶️ **Ronda 1** — turno de **${active.name}** ${ACTIVE_MARKER}`,
  });
}

/**
 * Merges Iniciativa pendiente into the finalized Iniciativa list. Any pending
 * entry whose total collides with an existing/finalized initiative — or with
 * another pending entry — gets rerolled (only the pending ones) until every
 * value is unique. Called by the round-advance flow when [*] wraps back to
 * position 1, i.e. a new round begins.
 */
export async function mergePendingInitiatives(
  finalized: InitEntry[],
  pending: InitEntry[],
  participantLines: string[],
): Promise<{ merged: InitEntry[]; rerollLog: string[] }> {
  if (pending.length === 0) return { merged: finalized, rerollLog: [] };

  const chars   = await loadCharacters();
  const spdMap  = await loadArchetypeSpdMap();
  const charById   = new Map(chars.map((c) => [c.id, c]));
  const charByName = new Map(chars.map((c) => [displayNameOf(c).toLowerCase(), c]));
  const lineIdByKey = new Map<string, string | null>();
  for (const line of participantLines) {
    const p = parseParticipantLine(line);
    if (!p) continue;
    lineIdByKey.set(keyOf(p.userId, p.name), p.characterId);
  }
  const spdFor = (e: InitEntry): number => {
    const id = lineIdByKey.get(keyOf(e.userId, e.name));
    const c  = id ? charById.get(id) : charByName.get(e.name.toLowerCase());
    return c ? (spdMap.get(c.archetype.toLowerCase()) ?? 0) : 0;
  };

  const pendingCopy = pending.map((e) => ({ ...e }));
  const rerollLog: string[] = [];
  const existingValues = new Set(finalized.map((e) => e.initiative));

  for (let attempt = 0; attempt < MAX_TIEBREAK_ATTEMPTS; attempt++) {
    const pendingByValue = new Map<number, number[]>();
    pendingCopy.forEach((e, i) => {
      const arr = pendingByValue.get(e.initiative) ?? [];
      arr.push(i);
      pendingByValue.set(e.initiative, arr);
    });

    let rerolled = false;
    for (const [value, idxs] of pendingByValue) {
      const collidesExisting = existingValues.has(value);
      const collidesPending  = idxs.length > 1;
      if (!collidesExisting && !collidesPending) continue;
      rerolled = true;
      const rerolls: string[] = [];
      for (const i of idxs) {
        const e   = pendingCopy[i];
        const spd = spdFor(e);
        const r   = rollD20();
        const t   = r + spd;
        rerolls.push(`**${e.name}** [${r}]🎲+${spd}=${t}`);
        pendingCopy[i] = { ...e, initiative: t };
      }
      rerollLog.push(`Empate en **${value}** → ${rerolls.join(" · ")}`);
    }
    if (!rerolled) break;
  }

  const merged = [...finalized, ...pendingCopy].sort((a, b) => b.initiative - a.initiative);
  return { merged, rerollLog };
}

const escape = {
  data: new SlashCommandSubcommandBuilder()
    .setName("escape")
    .setDescription("Intenta escapar de la batalla — requiere 0 HP o menos y una tirada 1d20 ≥ 15")
    .addStringOption((option: SlashCommandStringOption) =>
      option
        .setName("character")
        .setDescription("Personaje que intenta escapar")
        .setRequired(true)
        .setAutocomplete(true)
    ),

  async autocomplete(interaction: AutocompleteInteraction) {
    const channel = interaction.channel;
    const botId   = interaction.client.user?.id;
    if (!(channel instanceof ThreadChannel) || !botId) {
      await interaction.respond([]);
      return;
    }
    const starter = await findBattleStarterMessage(channel, botId);
    if (!starter) {
      await interaction.respond([]);
      return;
    }
    const lines = extractParticipantLines(getParticipantsField(starter.embeds[0]));
    const focused = interaction.options.getFocused().toLowerCase();

    const myNames: string[] = [];
    for (const line of lines) {
      if (hasEscapedMarker(line)) continue; // can't escape twice
      const p = parseParticipantLine(line);
      if (p && p.userId === interaction.user.id) myNames.push(p.name);
    }

    const matches = myNames
      .filter((n) => !focused || n.toLowerCase().includes(focused))
      .slice(0, 25)
      .map((n) => ({ name: n, value: n }));
    await interaction.respond(matches);
  },

  async execute(interaction: ChatInputCommandInteraction) {
    const channel = interaction.channel;
    if (!(channel instanceof ThreadChannel)) {
      await interaction.reply({
        content: "Este comando solo puede usarse dentro de un hilo de batalla.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const botId = interaction.client.user?.id;
    if (!botId) {
      await interaction.reply({ content: "Bot no inicializado.", flags: MessageFlags.Ephemeral });
      return;
    }

    const starter = await findBattleStarterMessage(channel, botId);
    if (!starter) {
      await interaction.reply({
        content: "Este hilo no parece ser una batalla (no se encontró el mensaje de inicio).",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const target      = interaction.options.getString("character", true).trim();
    const targetLower = target.toLowerCase();

    const embed = starter.embeds[0];
    const existing = extractParticipantLines(getParticipantsField(embed));

    const targetLine = existing.find((line) => {
      const p = parseParticipantLine(line);
      return p && p.userId === interaction.user.id && p.name.toLowerCase() === targetLower;
    });
    const participant = targetLine ? parseParticipantLine(targetLine) : null;

    if (!participant || !targetLine) {
      await interaction.reply({
        content: `No tienes a **${target}** en esta batalla.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (hasEscapedMarker(targetLine)) {
      await interaction.reply({
        content: `**${participant.name}** ya escapó de esta batalla.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (participant.currentHp > 0) {
      await interaction.reply({
        content: `**${participant.name}** aún tiene ${participant.currentHp}/${participant.maxHp} HP — sólo puede escapar con 0 HP o menos.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const roll     = rollD20();
    const success  = roll >= ESCAPE_ROLL_TARGET;
    const outcome  = success ? "Éxito" : "Falló";
    const narrative = `**${participant.name}** ha intentado Escapar. [${roll}]🎲 ${outcome}`;

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(ESCAPE_POST_BUTTON_ID)
        .setLabel("Post")
        .setStyle(ButtonStyle.Primary),
    );

    await interaction.reply({
      content: `🎲 Tirada 1d20: **[${roll}]** — ${success ? "✅ Éxito" : "❌ Falló"} (necesita ≥ ${ESCAPE_ROLL_TARGET}).\nPulsa **Post** para publicar el resultado en el hilo.`,
      components: [row],
      flags: MessageFlags.Ephemeral,
    });

    const reply = await interaction.fetchReply();

    // Fire-and-forget: awaiting the button click would exceed the 10s command
    // timeout in interactionCreate, but the initial reply is already sent.
    void (async () => {
      try {
        const btn = await reply.awaitMessageComponent<2>({
          filter: (i: ButtonInteraction) =>
            i.customId === ESCAPE_POST_BUTTON_ID && i.user.id === interaction.user.id,
          time: ESCAPE_BUTTON_TIMEOUT,
        }).catch(() => null);

        if (!btn) {
          await interaction.editReply({
            content: `⌛ Tiempo agotado. El resultado del intento no se publicó.`,
            components: [],
          }).catch(() => null);
          return;
        }

        await btn.deferUpdate().catch(() => null);
        await channel.send({ content: narrative });

        if (success) {
          // Re-fetch and mark [Escapó], preserving concurrent edits from other commands.
          const fresh    = await starter.fetch().catch(() => starter);
          const freshEmb = fresh.embeds[0];
          const freshLns = extractParticipantLines(getParticipantsField(freshEmb));
          const nextLns = freshLns.map((line) => {
            const p = parseParticipantLine(line);
            if (p && p.userId === interaction.user.id && p.name.toLowerCase() === targetLower) {
              return withEscapedMarker(line);
            }
            return line;
          });
          if (freshEmb) {
            await fresh.edit({ embeds: [rebuildEmbed(freshEmb, nextLns)] });
          }
        }

        await interaction.editReply({
          content: `Publicado en el hilo.`,
          components: [],
        }).catch(() => null);
      } catch (err) {
        console.error("[battle:escape] post button flow failed:", err);
      }
    })();
  },
};

// ---------- /nul battle initiative ----------
const initiative = {
  data: new SlashCommandSubcommandBuilder()
    .setName("initiative")
    .setDescription("Tira iniciativa 1d20+SPD — el resultado ordena los turnos de la batalla")
    .addStringOption((option: SlashCommandStringOption) =>
      option
        .setName("character")
        .setDescription("Personaje que tira iniciativa")
        .setRequired(true)
        .setAutocomplete(true)
    ),

  async autocomplete(interaction: AutocompleteInteraction) {
    const channel = interaction.channel;
    const botId   = interaction.client.user?.id;
    if (!(channel instanceof ThreadChannel) || !botId) {
      await interaction.respond([]);
      return;
    }
    const starter = await findBattleStarterMessage(channel, botId);
    if (!starter) {
      await interaction.respond([]);
      return;
    }

    const embed        = starter.embeds[0];
    const participants = extractParticipantLines(getParticipantsField(embed));
    const rolled       = extractAllInitiativeKeys(embed);

    const myPending: string[] = [];
    for (const line of participants) {
      if (hasEscapedMarker(line)) continue;
      const p = parseParticipantLine(line);
      if (!p || p.userId !== interaction.user.id) continue;
      if (rolled.has(keyOf(p.userId, p.name))) continue;
      myPending.push(p.name);
    }

    const focused = interaction.options.getFocused().toLowerCase();
    const matches = myPending
      .filter((n) => !focused || n.toLowerCase().includes(focused))
      .slice(0, 25)
      .map((n) => ({ name: n, value: n }));
    await interaction.respond(matches);
  },

  async execute(interaction: ChatInputCommandInteraction) {
    const channel = interaction.channel;
    if (!(channel instanceof ThreadChannel)) {
      await interaction.reply({
        content: "Este comando solo puede usarse dentro de un hilo de batalla.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const botId = interaction.client.user?.id;
    if (!botId) {
      await interaction.reply({ content: "Bot no inicializado.", flags: MessageFlags.Ephemeral });
      return;
    }

    const starter = await findBattleStarterMessage(channel, botId);
    if (!starter) {
      await interaction.reply({
        content: "Este hilo no parece ser una batalla (no se encontró el mensaje de inicio).",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const embed = starter.embeds[0];
    if (!embed) {
      await interaction.reply({ content: "Embed de batalla no encontrado.", flags: MessageFlags.Ephemeral });
      return;
    }

    const target      = interaction.options.getString("character", true).trim();
    const targetLower = target.toLowerCase();

    const participantLines = extractParticipantLines(getParticipantsField(embed));
    const myLine = participantLines.find((line) => {
      const p = parseParticipantLine(line);
      return p && p.userId === interaction.user.id && p.name.toLowerCase() === targetLower;
    });
    const myParticipant = myLine ? parseParticipantLine(myLine) : null;
    if (!myLine || !myParticipant) {
      await interaction.reply({
        content: `No tienes a **${target}** en esta batalla.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const alreadyRolled = extractAllInitiativeKeys(embed).has(keyOf(interaction.user.id, target));
    if (alreadyRolled) {
      await interaction.reply({
        content: `**${target}** ya tiró iniciativa.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const isPendingRoll = getRound(embed) > 0;

    // Resolve the character via the ID stamped on the participant line at /join.
    // Fall back to displayName if the line was written before IDs were added.
    const chars = await loadCharacters();
    const character = myParticipant.characterId
      ? chars.find((c) => c.id === myParticipant.characterId)
      : chars.find((c) => displayNameOf(c).toLowerCase() === targetLower);
    if (!character) {
      await interaction.reply({
        content: `No pude encontrar los datos de **${target}** en la hoja de personajes.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const spd   = await getSpd(character.archetype);
    const roll  = rollD20();
    const total = roll + spd;

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(INIT_POST_BUTTON_ID)
        .setLabel("Post")
        .setStyle(ButtonStyle.Primary),
    );

    const ephemeralBody = isPendingRoll
      ? `🎲 **${target}** — iniciativa (**pendiente**): **[${roll}]** + SPD ${spd} = **${total}**.\nPulsa **Post** para publicar; entrará al orden al inicio de la próxima ronda.`
      : `🎲 **${target}** — iniciativa: **[${roll}]** + SPD ${spd} = **${total}**.\nPulsa **Post** para publicar y añadirlo al orden.`;

    await interaction.reply({
      content: ephemeralBody,
      components: [row],
      flags: MessageFlags.Ephemeral,
    });

    const reply = await interaction.fetchReply();

    void (async () => {
      try {
        const btn = await reply.awaitMessageComponent<2>({
          filter: (i: ButtonInteraction) =>
            i.customId === INIT_POST_BUTTON_ID && i.user.id === interaction.user.id,
          time: INIT_BUTTON_TIMEOUT,
        }).catch(() => null);

        if (!btn) {
          await interaction.editReply({
            content: `⌛ Tiempo agotado. La iniciativa no se publicó.`,
            components: [],
          }).catch(() => null);
          return;
        }

        await btn.deferUpdate().catch(() => null);

        // Re-fetch embed so we act on the latest state (concurrent edits, round advances, etc.).
        const fresh    = await starter.fetch().catch(() => starter);
        const freshEmb = fresh.embeds[0];
        if (!freshEmb) {
          await interaction.editReply({ content: "Embed no disponible.", components: [] }).catch(() => null);
          return;
        }

        const freshParticipants = extractParticipantLines(getParticipantsField(freshEmb));
        const freshMain         = extractInitEntries(getInitiativeField(freshEmb));
        const freshPending      = extractInitEntries(getPendingInitField(freshEmb));
        const freshRound        = getRound(freshEmb);
        const routeToPending    = freshRound > 0;
        const myKey             = keyOf(interaction.user.id, target);
        const already           = freshMain.some((e) => keyOf(e.userId, e.name) === myKey)
                               || freshPending.some((e) => keyOf(e.userId, e.name) === myKey);

        // Public narrative — reflects the resolved destination
        await channel.send({
          content: routeToPending
            ? `**${target}** tira iniciativa (pendiente para la próxima ronda): [${roll}]🎲 + SPD ${spd} = **${total}**`
            : `**${target}** tira iniciativa: [${roll}]🎲 + SPD ${spd} = **${total}**`,
        });

        if (already) {
          await interaction.editReply({ content: `Publicado en el hilo (ya estaba registrado).`, components: [] }).catch(() => null);
          return;
        }

        if (routeToPending) {
          const nextPending = [...freshPending, { userId: interaction.user.id, name: target, initiative: total }];
          await fresh.edit({
            embeds: [rebuildEmbed(freshEmb, freshParticipants, {
              pending: buildInitiativeField(nextPending, false),
            })],
          });
          await interaction.editReply({
            content: `Publicado en el hilo. Entrarás al orden al inicio de la próxima ronda.`,
            components: [],
          }).catch(() => null);
          return;
        }

        // Round 0 flow: add to main initiative, finalize if complete.
        const nextEntries: InitEntry[] = [
          ...freshMain,
          { userId: interaction.user.id, name: target, initiative: total },
        ];

        if (!isInitiativeComplete(freshParticipants, nextEntries)) {
          const initValue = buildInitiativeField(nextEntries, false);
          await fresh.edit({
            embeds: [rebuildEmbed(freshEmb, freshParticipants, { initiative: initValue })],
          });
          await interaction.editReply({ content: `Publicado en el hilo.`, components: [] }).catch(() => null);
          return;
        }

        await finalizeInitiative(channel, fresh, freshEmb, freshParticipants, nextEntries);
        await interaction.editReply({ content: `Publicado en el hilo.`, components: [] }).catch(() => null);
      } catch (err) {
        console.error("[battle:initiative] post button flow failed:", err);
      }
    })();
  },
};

export const commandGroup: CommandGroup = {
  data: new SlashCommandSubcommandGroupBuilder()
    .setName("battle")
    .setDescription("Comandos de batalla")
    .addSubcommand(start.data)
    .addSubcommand(join.data)
    .addSubcommand(leave.data)
    .addSubcommand(escape.data)
    .addSubcommand(initiative.data),
  subcommands: { start, join, leave, escape, initiative },
};
