import { Client, Events } from "discord.js";
import { runBackfillIfEmpty } from "../services/rolBackfill.js";
import { migrateLegacyJsonl } from "../services/rolExport.js";
import { hydrateMdFromJsonl } from "../services/mdExport.js";
import { syncAllGuildChannels } from "../services/commandChannels.js";
import { syncAllGuildMembers } from "../services/guildMembers.js";

export const event = {
  name: Events.ClientReady,
  once: true,
  async execute(client: Client) {
    const guilds = client.guilds.cache.map((g) => `  - ${g.name} (${g.id})`).join("\n");
    console.log(
      `[Bot] Online as ${client.user?.tag}\n` +
      `[Bot] Active in ${client.guilds.cache.size} server(s):\n${guilds}`
    );

    // Canales y miembros para el panel (Comandos y Ajustes → Administradores).
    syncAllGuildChannels(client).catch((err) => {
      console.error("[Channels] Startup sync failed:", err);
    });
    syncAllGuildMembers(client).catch((err) => {
      console.error("[Members] Startup sync failed:", err);
    });

    // Fire-and-forget: keep the ready handler non-blocking so the bot stays
    // responsive while migration / historical fetch / MD hydration run.
    (async () => {
      await migrateLegacyJsonl();
      await runBackfillIfEmpty(client);
      await hydrateMdFromJsonl();
    })().catch((err) => {
      console.error("[RolExport] Startup pipeline failed:", err);
    });
  },
};
