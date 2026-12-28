import { FormEvent, useState } from "react";
import { DEV_GUILD_ID, getGuildId, isGuildAllowed, setGuildId, useGuildId } from "../hooks/useGuildId.js";
import AdminsSection from "../components/AdminsSection.js";
import AppearanceSection from "../components/AppearanceSection.js";
import UnbelievaBoatSection from "../components/UnbelievaBoatSection.js";

const ALL_PRESETS = [
  { id: DEV_GUILD_ID,          label: "B.E.L.L ( DEV )" },
  { id: "1561587115299573871", label: "B.E.L.L ( QA - Coffee Break )" },
  { id: "1409746136490840067", label: "B.E.L.L ( Nul )" },
] as const;

/** DEV solo aparece si este build puede usarlo (ver `DEV_GUILD_ALLOWED`). */
const PRESETS = ALL_PRESETS.filter((p) => isGuildAllowed(p.id));

export default function Settings() {
  const currentId         = useGuildId();
  const [value, setValue] = useState(getGuildId());
  const [msg, setMsg]     = useState<string | null>(null);

  function flash(text: string) {
    setMsg(text);
    setTimeout(() => setMsg(null), 2000);
  }

  function pick(id: string, label: string) {
    setGuildId(id);
    setValue(id);
    flash(`Guild ID cambiado a ${label}.`);
  }

  function save(e: FormEvent) {
    e.preventDefault();
    if (!isGuildAllowed(value)) {
      flash("El servidor de desarrollo no está disponible en esta versión.");
      return;
    }
    setGuildId(value);
    flash(value.trim() ? "Guardado." : "Guild ID eliminado.");
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, overflow: "hidden" }}>
      <div className="page-header">
        <div>
          <p className="page-title">Ajustes</p>
          <p className="page-subtitle">Configuración del panel de administración</p>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "24px 28px", display: "flex", flexDirection: "column", gap: 20 }}>
        <section
          style={{
            background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10,
            padding: 20, display: "flex", flexDirection: "column", gap: 14, maxWidth: 560,
          }}
        >
          <h3 style={{ margin: 0 }}>Seleccionar bot</h3>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>
            Cambia rápido entre los guilds de los entornos del bot. El panel se filtra por este guild.
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {PRESETS.map((p) => {
              const active = p.id === currentId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => pick(p.id, p.label)}
                  style={{
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    padding: "10px 14px", borderRadius: 8,
                    color: "var(--text)",
                    border: `1px solid ${active ? "var(--accent)" : "var(--border)"}`,
                    background: active ? "var(--accent-subtle)" : "transparent",
                    cursor: "pointer", fontSize: 14, textAlign: "left",
                  }}
                >
                  <span>{p.label}</span>
                  <span style={{ fontFamily: "monospace", fontSize: 12, color: "var(--text-muted)" }}>
                    {active ? "● activo" : p.id}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <AppearanceSection />

        <AdminsSection />

        <UnbelievaBoatSection />

        <form
          onSubmit={save}
          style={{
            background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10,
            padding: 20, display: "flex", flexDirection: "column", gap: 14, maxWidth: 560,
          }}
        >
          <h3 style={{ margin: 0 }}>Guild ID manual</h3>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>
            Para apuntar a un servidor que no está en la lista. Activa el Modo Desarrollador en Discord,
            click derecho sobre el servidor → <em>Copiar ID del servidor</em>.
          </p>

          <div>
            <label>Guild ID</label>
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="123456789012345678"
              style={{ fontFamily: "monospace" }}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, alignItems: "center" }}>
            {msg && <p style={{ fontSize: 13, margin: 0, color: "var(--text-muted)" }}>{msg}</p>}
            <button type="submit">Guardar</button>
          </div>
        </form>
      </div>
    </div>
  );
}
