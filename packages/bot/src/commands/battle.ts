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
const EMPTY_HINT          = "— sin participantes —";
const FORMAT_HINT         = "`[Usuario] Personaje(HP/HP) — Efectos`";
const ROUND_FIELD         = "Ronda";
const PARTICIPANTS_FIELD  = "Participantes";
const ESCAPED_MARKER      = "[Escapó]";
const PARTICIPANT_LINE_RE      = /^\[<@!?(\d+)>\]\s+\*\*(.+?)\*\*\(/;
const PARTICIPANT_LINE_HP_RE   = /^\[<@!?(\d+)>\]\s+\*\*(.+?)\*\*\((-?\d+)\/(-?\d+)\)/;
const ESCAPE_ROLL_TARGET       = 15;
const ESCAPE_BUTTON_TIMEOUT    = 5 * 60 * 1000;
const ESCAPE_POST_BUTTON_ID    = "battle:escape:post";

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

async function getMaxHp(archetypeName: string): Promise<number> {
  if (!archetypeName) return 0;
  const sheet = await getSheetData("ARCHETYPES");
  const row = sheet.rows.find(
    (r) => rv(r as Record<string, unknown>, "name").toLowerCase() === archetypeName.toLowerCase()
  );
  if (!row) return 0;
  const parsed = parseArchetypeData(row as Record<string, unknown>);
  const n = parseInt(parsed.hp, 10);
  return isNaN(n) ? 0 : n;
}

function buildEmptyBattleEmbed(): EmbedBuilder {
  return new EmbedBuilder()
    .setTitle(EMBED_TITLE)
    .setColor("#ed4245")
    .setDescription("_Instrucciones de batalla pendientes._")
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

function participantLine(discordId: string, name: string, hp: number, effects: string[] = []): string {
  const base = `[<@${discordId}>] **${name}**(${hp}/${hp})`;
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

function rebuildEmbed(embed: Embed, newLines: string[], round?: number): EmbedBuilder {
  const nextRound = round ?? getRound(embed);
  return EmbedBuilder.from(embed).setFields(
    { name: ROUND_FIELD,        value: String(nextRound),                inline: true },
    { name: PARTICIPANTS_FIELD, value: rebuildParticipantsField(newLines) },
  );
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

    const starter = await thread.send({ embeds: [buildEmptyBattleEmbed()] });
    await starter.pin().catch(() => null);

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
    const newLine = participantLine(interaction.user.id, label, maxHp);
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
    .setDescription("Sal de la batalla (sólo en ronda 0) — sin personaje, quita todos los tuyos")
    .addStringOption((option: SlashCommandStringOption) =>
      option
        .setName("character")
        .setDescription("Personaje a retirar (omite para quitar todos los tuyos)")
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
    const lines = extractParticipantLines(getParticipantsField(starter.embeds[0]));
    const focused = interaction.options.getFocused().toLowerCase();

    const myNames: string[] = [];
    for (const line of lines) {
      const m = line.match(PARTICIPANT_LINE_RE);
      if (m && m[1] === interaction.user.id) myNames.push(m[2]);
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

    const round = getRound(embed);
    if (round > 0) {
      await interaction.reply({
        content: `La batalla ya empezó (ronda ${round}). No puedes usar \`/leave\` — usa \`/escape\` si tu personaje llega a 0 HP.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const existing = extractParticipantLines(getParticipantsField(embed));

    const target = interaction.options.getString("character")?.trim() || null;
    const targetLower = target?.toLowerCase();

    const kept: string[] = [];
    const removed: string[] = [];
    for (const line of existing) {
      const m = line.match(PARTICIPANT_LINE_RE);
      const mine = m && m[1] === interaction.user.id;
      const matchesTarget = targetLower ? mine && m![2].toLowerCase() === targetLower : mine;
      if (matchesTarget) removed.push(m![2]);
      else kept.push(line);
    }

    if (removed.length === 0) {
      const msg = target
        ? `No tienes a **${target}** en esta batalla.`
        : `No tienes personajes en esta batalla.`;
      await interaction.reply({ content: msg, flags: MessageFlags.Ephemeral });
      return;
    }

    await starter.edit({ embeds: [rebuildEmbed(embed, kept)] });

    const msg = removed.length === 1
      ? `Saliste de la batalla con **${removed[0]}**.`
      : `Saliste de la batalla (${removed.length} personajes: ${removed.map((n) => `**${n}**`).join(", ")}).`;
    await interaction.reply({ content: msg, flags: MessageFlags.Ephemeral });
  },
};

// ---------- /nul battle escape ----------
interface ParticipantParsed {
  userId:    string;
  name:      string;
  currentHp: number;
  maxHp:     number;
  raw:       string;
}

function parseParticipantLine(line: string): ParticipantParsed | null {
  const m = line.match(PARTICIPANT_LINE_HP_RE);
  if (!m) return null;
  return {
    userId:    m[1],
    name:      m[2],
    currentHp: parseInt(m[3], 10),
    maxHp:     parseInt(m[4], 10),
    raw:       line,
  };
}

function rollD20(): number {
  return Math.floor(Math.random() * 20) + 1;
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

export const commandGroup: CommandGroup = {
  data: new SlashCommandSubcommandGroupBuilder()
    .setName("battle")
    .setDescription("Comandos de batalla")
    .addSubcommand(start.data)
    .addSubcommand(join.data)
    .addSubcommand(leave.data)
    .addSubcommand(escape.data),
  subcommands: { start, join, leave, escape },
};
