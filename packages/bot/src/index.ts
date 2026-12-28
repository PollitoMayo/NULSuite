import * as Sentry from "@sentry/node";
import { ExtendedClient } from "./types/ExtendedClient.js";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV ?? "production",
  sendDefaultPii: true,
});
import { loadCommands } from "./handlers/commandHandler.js";
import { loadEvents } from "./handlers/eventHandler.js";
import { runMigrations } from "./db/migrate.js";
import { initReminders } from "./services/reminders.js";
import { syncBotCommands } from "./services/commandChannels.js";
import { registerLoadedCommands } from "./services/registerCommands.js";

const token = process.env.DISCORD_TOKEN;

if (!token) throw new Error("DISCORD_TOKEN is not set in environment variables.");

const client = new ExtendedClient();

(async () => {
  if (process.env.SKIP_MIGRATIONS === "1") {
    console.log("[DB] SKIP_MIGRATIONS=1 — skipping migrator (read/write-only role).");
  } else {
    await runMigrations();
    console.log("[DB] Migrations up to date.");
  }
  await loadCommands(client);
  await syncBotCommands(client).catch((err) => console.error("[Commands] Sync to DB failed:", err));
  // Discord guarda su propia copia de nombre/descripción/opciones: para que
  // tome los cambios del panel hay que volver a registrar los comandos.
  await registerLoadedCommands(client).catch((err) => console.error("[Register] Failed:", err));
  await loadEvents(client);
  await client.login(token);
  await initReminders(client);
})();
