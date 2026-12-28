import { FormEvent, useEffect, useState } from "react";

/** Ajustes → UnbelievaBoat: token para importar dinero e items al agregar un
 *  usuario. Se guarda cifrado solo en este computador; el panel nunca vuelve
 *  a mostrarlo, solo indica si hay uno guardado. */
export default function UnbelievaBoatSection() {
  const [hasToken, setHasToken] = useState<boolean | null>(null);
  const [value,    setValue]    = useState("");
  const [saving,   setSaving]   = useState(false);
  const [msg,      setMsg]      = useState<string | null>(null);
  const [error,    setError]    = useState<string | null>(null);

  useEffect(() => {
    Promise.resolve()
      .then(() => window.api.unbelievaboat.hasToken())
      .then(setHasToken)
      .catch(() => setHasToken(false));
  }, []);

  async function save(token: string | null) {
    setSaving(true);
    setError(null);
    const res = await Promise.resolve()
      .then(() => window.api.unbelievaboat.setToken(token))
      .catch(() => null);
    setSaving(false);
    if (!res?.success) {
      setError(res && !res.success ? res.error : "No se pudo guardar el token.");
      return;
    }
    setHasToken(token !== null);
    setValue("");
    setMsg(token ? "Token guardado." : "Token borrado.");
    setTimeout(() => setMsg(null), 2000);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (value.trim()) save(value.trim());
  }

  return (
    <form
      onSubmit={submit}
      style={{
        background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10,
        padding: 20, display: "flex", flexDirection: "column", gap: 14, maxWidth: 560,
      }}
    >
      <h3 style={{ margin: 0 }}>UnbelievaBoat</h3>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        Con un token, al agregar un usuario se puede importar su dinero e items desde UnbelievaBoat.
        Créalo en <code>unbelievaboat.com/applications</code> y autoriza la aplicación en el servidor.
        Se guarda cifrado solo en este computador.
      </p>

      <p style={{ fontSize: 13, margin: 0 }}>
        {hasToken === null ? "Revisando…" : hasToken ? "✅ Hay un token guardado." : "Sin token: la importación está desactivada."}
      </p>

      <div>
        <label>{hasToken ? "Reemplazar token" : "Token"}</label>
        <input
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Pega aquí el token"
          autoComplete="off"
          spellCheck={false}
          style={{ fontFamily: "monospace" }}
        />
      </div>

      {error && <p style={{ fontSize: 13, margin: 0, color: "var(--danger)" }}>{error}</p>}

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, alignItems: "center" }}>
        {msg && <p style={{ fontSize: 13, margin: 0, color: "var(--text-muted)" }}>{msg}</p>}
        {hasToken && (
          <button type="button" className="ghost" onClick={() => save(null)} disabled={saving}>
            Borrar token
          </button>
        )}
        <button type="submit" disabled={saving || !value.trim()}>{saving ? "Guardando…" : "Guardar"}</button>
      </div>
    </form>
  );
}
