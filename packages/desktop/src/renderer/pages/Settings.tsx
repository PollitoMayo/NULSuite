import { FormEvent, useState } from "react";
import { getGuildId, setGuildId } from "../hooks/useGuildId.js";

export default function Settings() {
  const [value, setValue] = useState(getGuildId());
  const [msg, setMsg]     = useState<string | null>(null);

  function save(e: FormEvent) {
    e.preventDefault();
    setGuildId(value);
    setMsg(value.trim() ? "Guardado." : "Guild ID eliminado.");
    setTimeout(() => setMsg(null), 2000);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, overflow: "hidden" }}>
      <div className="page-header">
        <div>
          <p className="page-title">Ajustes</p>
          <p className="page-subtitle">Configuración del panel de administración</p>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "24px 28px" }}>
        <form
          onSubmit={save}
          style={{
            background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10,
            padding: 20, display: "flex", flexDirection: "column", gap: 14, maxWidth: 560,
          }}
        >
          <h3 style={{ margin: 0 }}>Guild ID de Discord</h3>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>
            El ID numérico del servidor de Discord donde opera el bot. Todas las vistas de Economía
            (usuarios, items, comandos) se filtran por este guild. Para copiarlo, activa el Modo
            Desarrollador en Discord, haz click derecho sobre el servidor → <em>Copiar ID del servidor</em>.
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
