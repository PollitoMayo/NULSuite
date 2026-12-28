import { setThemePref, useThemePref, type ThemePref } from "../hooks/useTheme.js";

const OPTIONS: { id: ThemePref; label: string; icon: string; hint: string }[] = [
  { id: "system", label: "Sistema", icon: "💻", hint: "Sigue el modo claro u oscuro del computador" },
  { id: "light",  label: "Claro",   icon: "☀️", hint: "Siempre claro" },
  { id: "dark",   label: "Oscuro",  icon: "🌙", hint: "Siempre oscuro" },
];

/** Ajustes → Apariencia: tema claro, oscuro o el del sistema. Se guarda en
 *  este computador. */
export default function AppearanceSection() {
  const pref = useThemePref();
  return (
    <section
      style={{
        background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10,
        padding: 20, display: "flex", flexDirection: "column", gap: 14, maxWidth: 560,
      }}
    >
      <h3 style={{ margin: 0 }}>Apariencia</h3>
      <div role="radiogroup" aria-label="Tema" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {OPTIONS.map((o) => {
          const active = pref === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={active}
              title={o.hint}
              onClick={() => setThemePref(o.id)}
              style={{
                flex: "1 1 120px", display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                padding: "10px 14px", borderRadius: 8, fontSize: 14, cursor: "pointer",
                color: "var(--text)",
                border: `1px solid ${active ? "var(--accent)" : "var(--border)"}`,
                background: active ? "var(--accent-subtle)" : "transparent",
                fontWeight: active ? 700 : 500,
              }}
            >
              <span aria-hidden>{o.icon}</span>{o.label}
            </button>
          );
        })}
      </div>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        {OPTIONS.find((o) => o.id === pref)!.hint}. Se guarda solo en este computador.
      </p>
    </section>
  );
}
