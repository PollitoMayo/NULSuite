import { useState } from "react";
import { useGuildId } from "../hooks/useGuildId.js";
import EconomyCommands from "./EconomyCommands.js";
import Commands from "./Commands.js";

type Tab = "messages" | "commands" | "events";

const TABS: { id: Tab; label: string }[] = [
  { id: "messages", label: "Mensajes personalizados" },
  { id: "commands", label: "Comandos" },
  { id: "events",   label: "Eventos" },
];

/** Todo lo que configura a la asistente: sus textos, sus comandos slash y lo
 *  que detecta en el chat. */
export default function Bell() {
  const guildId = useGuildId();
  const [tab, setTab] = useState<Tab>("messages");

  if (!guildId) {
    return (
      <div className="empty-state">
        <p className="empty-title">Falta configurar el Guild ID</p>
        <p className="muted">Ve a Ajustes y selecciona un bot antes de usar esta sección.</p>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, overflow: "hidden" }}>
      <div className="page-header">
        <div>
          <p className="page-title">B.E.L.L</p>
          <p className="page-subtitle">Configura cómo responde la asistente del servidor</p>
        </div>
      </div>

      <div role="tablist" style={{ padding: "0 28px", display: "flex", gap: 8, borderBottom: "1px solid var(--border)" }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? "" : "ghost"}
            onClick={() => setTab(t.id)}
            style={{ borderRadius: 0, borderBottom: tab === t.id ? "2px solid var(--accent)" : "2px solid transparent" }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" style={{ flex: 1, overflowY: "auto", padding: "24px 28px" }}>
        {tab === "messages" && <EconomyCommands />}
        {tab === "commands" && <Commands key="slash" kind="slash" />}
        {tab === "events"   && <Commands key="events" kind="events" />}
      </div>
    </div>
  );
}
