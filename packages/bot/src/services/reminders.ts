import { and, eq, sql } from "drizzle-orm";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  type ButtonInteraction,
  type Client,
} from "discord.js";
import {
  economyReminders,
  users,
  type EconomyCommandKind,
  type EconomyReminder,
} from "@nul/shared";
import { db } from "../db/client.js";
import { getCooldownDueAt } from "./economy.js";

export const REMIND_BUTTON_PREFIX = "economy-remind:";

const timers = new Map<string, NodeJS.Timeout>();
let clientRef: Client | null = null;

/** setTimeout clamps to int32 ms (~24.8 days). Clamp to one day to be safe —
 *  cooldowns in this bot never exceed a few hours anyway. */
const MAX_DELAY_MS = 24 * 60 * 60 * 1000;

const REMIND_TEXT: Record<EconomyCommandKind, string> = {
  WORK:  "⏰ Ya puedes volver a trabajar: usa `/nul work`.",
  CRIME: "⏰ Ya puedes volver a delinquir: usa `/nul crime`.",
};

/** Called once from index.ts after the client logs in. Reloads any pending
 *  reminders stored in the DB from a previous run and schedules them. */
export async function initReminders(client: Client): Promise<void> {
  clientRef = client;
  const rows = await db.select().from(economyReminders);
  for (const row of rows) scheduleOne(row);
  if (rows.length) console.log(`[Reminders] Rescheduled ${rows.length} pending reminder(s).`);
}

function scheduleOne(row: EconomyReminder): void {
  const existing = timers.get(row.id);
  if (existing) clearTimeout(existing);

  const delay = Math.min(Math.max(0, row.dueAt.getTime() - Date.now()), MAX_DELAY_MS);
  const handle = setTimeout(() => void fire(row), delay);
  timers.set(row.id, handle);
}

async function fire(row: EconomyReminder): Promise<void> {
  timers.delete(row.id);
  try {
    const user = await clientRef?.users.fetch(row.discordId);
    await user?.send(REMIND_TEXT[row.kind]);
  } catch (err) {
    console.warn(`[Reminders] Failed to DM ${row.discordId}:`, err);
  }
  await db.delete(economyReminders).where(eq(economyReminders.id, row.id));
}

export async function createReminder(args: {
  userId:    string;
  kind:      EconomyCommandKind;
  discordId: string;
  guildId:   string;
  dueAt:     Date;
}): Promise<void> {
  const [row] = await db
    .insert(economyReminders)
    .values(args)
    .onConflictDoUpdate({
      target: [economyReminders.userId, economyReminders.kind],
      set:    { dueAt: args.dueAt, discordId: args.discordId, guildId: args.guildId, createdAt: sql`now()` },
    })
    .returning();
  scheduleOne(row);
}

export async function hasPendingReminder(userId: string, kind: EconomyCommandKind): Promise<boolean> {
  const [row] = await db
    .select({ id: economyReminders.id })
    .from(economyReminders)
    .where(and(eq(economyReminders.userId, userId), eq(economyReminders.kind, kind)))
    .limit(1);
  return !!row;
}

/** Builds the row of "Recuérdamelo" buttons attached to work/crime replies.
 *  The discordId is encoded in the customId so only the original invoker can
 *  arm the reminder — anyone else clicking gets an ephemeral refusal. */
export function buildRemindButtonRow(
  kind:      EconomyCommandKind,
  discordId: string,
): ActionRowBuilder<ButtonBuilder> {
  const button = new ButtonBuilder()
    .setCustomId(`${REMIND_BUTTON_PREFIX}${kind}:${discordId}`)
    .setLabel("Recuérdamelo")
    .setStyle(ButtonStyle.Secondary)
    .setEmoji("⏰");
  return new ActionRowBuilder<ButtonBuilder>().addComponents(button);
}

export async function handleRemindButton(interaction: ButtonInteraction): Promise<void> {
  const rest = interaction.customId.slice(REMIND_BUTTON_PREFIX.length);
  const [kindRaw, ownerDiscordId] = rest.split(":");
  if (kindRaw !== "WORK" && kindRaw !== "CRIME") {
    await interaction.reply({ content: "Botón inválido.", flags: MessageFlags.Ephemeral });
    return;
  }
  const kind = kindRaw as EconomyCommandKind;

  if (interaction.user.id !== ownerDiscordId) {
    await interaction.reply({ content: "Este botón no es para ti.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (!interaction.guildId) {
    await interaction.reply({ content: "Solo funciona en un servidor.", flags: MessageFlags.Ephemeral });
    return;
  }

  const [userRow] = await db
    .select()
    .from(users)
    .where(and(eq(users.guildId, interaction.guildId), eq(users.discordId, interaction.user.id)))
    .limit(1);
  if (!userRow) {
    await interaction.reply({ content: "No tienes cuenta en la economía aún.", flags: MessageFlags.Ephemeral });
    return;
  }

  const dueAtMs = await getCooldownDueAt(userRow.id, kind, interaction.guildId);
  if (!dueAtMs) {
    await interaction.reply({
      content: `Ya puedes usar \`/nul ${kind.toLowerCase()}\` ahora mismo.`,
      flags:   MessageFlags.Ephemeral,
    });
    return;
  }

  await createReminder({
    userId:    userRow.id,
    kind,
    discordId: interaction.user.id,
    guildId:   interaction.guildId,
    dueAt:     new Date(dueAtMs),
  });

  const dueUnix = Math.floor(dueAtMs / 1000);
  await interaction.reply({
    content: `✅ Te avisaré por DM <t:${dueUnix}:R> cuando puedas usar \`/nul ${kind.toLowerCase()}\` de nuevo.`,
    flags:   MessageFlags.Ephemeral,
  });
}
