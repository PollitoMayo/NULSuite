import { and, eq, sql } from "drizzle-orm";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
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
import { getCommandChannels } from "./commandChannels.js";
import { T } from "../texts.js";
import { COLOR_PRIMARY, COLOR_SECONDARY } from "../theme.js";

/** Reply ephemeral a un click del botón de reminder usando el formato V2
 *  (barra de color al costado). El color decide si es éxito (primario) o un
 *  camino secundario/error (secundario). */
function replyReminderContainer(
  interaction: ButtonInteraction,
  color:       number,
  text:        string,
): Promise<unknown> {
  const container = new ContainerBuilder()
    .setAccentColor(color)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(text));
  return interaction.reply({
    flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    components: [container],
  });
}

export const REMIND_BUTTON_PREFIX = "economy-remind:";

const timers = new Map<string, NodeJS.Timeout>();
let clientRef: Client | null = null;

/** setTimeout clamps to int32 ms (~24.8 days). Clamp to one day to be safe —
 *  cooldowns in this bot never exceed a few hours anyway. */
const MAX_DELAY_MS = 24 * 60 * 60 * 1000;

const REMIND_COMMAND: Record<EconomyCommandKind, string> = {
  WORK:  "chambear",
  CRIME: "crimen",
};

/** Hora actual (0-23) en Chile, independiente del TZ del contenedor. */
function chileHour(): number {
  return Number(new Intl.DateTimeFormat("es-CL", {
    timeZone: "America/Santiago", hour: "2-digit", hourCycle: "h23",
  }).format(new Date()));
}

const REMIND_AVAILABLE_NOW: Record<EconomyCommandKind, string> = {
  WORK:  T.economy.chambear.reminderAvailableNow,
  CRIME: T.economy.crimen.reminderAvailableNow,
};

const REMIND_PROMISE: Record<EconomyCommandKind, (dueUnix: number) => string> = {
  WORK:  T.economy.chambear.reminderPromise,
  CRIME: T.economy.crimen.reminderPromise,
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
    // Canales asignados desde el panel en el servidor donde se pidió.
    const channelIds = await getCommandChannels(row.guildId, REMIND_COMMAND[row.kind]).catch(() => []);
    const container = new ContainerBuilder()
      .setAccentColor(COLOR_PRIMARY)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(T.economy.reminders.dm(REMIND_COMMAND[row.kind], chileHour(), channelIds)),
      );
    await user?.send({ flags: MessageFlags.IsComponentsV2, components: [container] });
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
    .setLabel(T.economy.reminders.buttonLabel)
    .setStyle(ButtonStyle.Secondary)
    .setEmoji("⏰");
  return new ActionRowBuilder<ButtonBuilder>().addComponents(button);
}

export async function handleRemindButton(interaction: ButtonInteraction): Promise<void> {
  const rest = interaction.customId.slice(REMIND_BUTTON_PREFIX.length);
  const [kindRaw, ownerDiscordId] = rest.split(":");
  if (kindRaw !== "WORK" && kindRaw !== "CRIME") {
    await replyReminderContainer(interaction, COLOR_SECONDARY, T.economy.reminders.invalidButton);
    return;
  }
  const kind = kindRaw as EconomyCommandKind;

  if (interaction.user.id !== ownerDiscordId) {
    await replyReminderContainer(interaction, COLOR_SECONDARY, T.economy.reminders.notYours);
    return;
  }
  if (!interaction.guildId) {
    await replyReminderContainer(interaction, COLOR_SECONDARY, T.economy.common.guildOnlyShort);
    return;
  }

  const [userRow] = await db
    .select()
    .from(users)
    .where(and(eq(users.guildId, interaction.guildId), eq(users.discordId, interaction.user.id)))
    .limit(1);
  if (!userRow) {
    await replyReminderContainer(interaction, COLOR_SECONDARY, T.economy.reminders.noAccount);
    return;
  }

  const dueAtMs = await getCooldownDueAt(userRow.id, kind, interaction.guildId);
  if (!dueAtMs) {
    await replyReminderContainer(interaction, COLOR_SECONDARY, REMIND_AVAILABLE_NOW[kind]);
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
  const registered = new ContainerBuilder()
    .setAccentColor(COLOR_PRIMARY)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(T.economy.reminders.registeredTitle))
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(REMIND_PROMISE[kind](dueUnix)));
  await interaction.reply({
    flags:      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    components: [registered],
  });
}
