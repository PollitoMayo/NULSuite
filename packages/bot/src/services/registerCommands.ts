import { isNotNull } from "drizzle-orm";
import { REST, Routes } from "discord.js";
import { botCommands } from "@nul/shared";
import { db } from "../db/client.js";
import { isTopLevelCommand, type CommandModule } from "../types/Command.js";
import type { ExtendedClient } from "../types/ExtendedClient.js";

/** Descripciones editadas desde el panel, por nombre de comando. */
async function loadDescriptionOverrides(): Promise<Map<string, string>> {
  const rows = await db
    .select({ name: botCommands.name, override: botCommands.descriptionOverride })
    .from(botCommands)
    .where(isNotNull(botCommands.descriptionOverride));
  return new Map(rows.filter((r) => r.override).map((r) => [r.name, r.override!]));
}

/** Arma el payload para Discord. Los comandos slash usan la descripción del
 *  panel si existe; si la base no responde, se usan las del código. */
export async function buildCommandBody(entries: CommandModule[]): Promise<object[]> {
  const overrides = await loadDescriptionOverrides().catch((err) => {
    console.warn("[Register] Could not read description overrides, using code defaults:", err);
    return new Map<string, string>();
  });
  return entries.map((entry) => {
    const json = entry.data.toJSON() as { name: string; description?: string };
    const override = isTopLevelCommand(entry) ? overrides.get(json.name) : undefined;
    return override ? { ...json, description: override } : json;
  });
}

/** Registra los comandos en Discord. En desarrollo, solo en `GUILD_ID` (se
 *  aplica al instante); si no, de forma global. Mismo criterio que
 *  `deploy-commands`. */
export async function putCommands(body: object[]): Promise<string> {
  const token    = process.env.DISCORD_TOKEN;
  const clientId = process.env.CLIENT_ID;
  const guildId  = process.env.GUILD_ID;
  if (!token || !clientId) throw new Error("DISCORD_TOKEN and CLIENT_ID must be set.");

  const rest = new REST().setToken(token);
  if (process.env.NODE_ENV === "development" && guildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });
    return `guild ${guildId} (DEV)`;
  }
  await rest.put(Routes.applicationCommands(clientId), { body });
  return "global (PROD)";
}

/** Al arrancar: registra en Discord los comandos que este proceso cargó, con
 *  las descripciones vigentes en la base. */
export async function registerLoadedCommands(client: ExtendedClient): Promise<void> {
  const entries: CommandModule[] = [
    ...client.contextMenuCommands.values(),
    ...client.topLevelCommands.values(),
  ];
  const body  = await buildCommandBody(entries);
  const where = await putCommands(body);
  console.log(`[Register] Registered ${body.length} command(s) in ${where}.`);
}
