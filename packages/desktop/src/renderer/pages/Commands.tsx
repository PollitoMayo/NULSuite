import { useEffect, useMemo, useState } from "react";
import type { CommandChannelsDto, CommandChannelsRequest, CommandDescriptionRequest } from "@nul/shared";
import { request } from "../hooks/useApi.js";
import { useGuildId } from "../hooks/useGuildId.js";

/** Lista los comandos (kind "slash") o las detecciones del chat (kind
 *  "message") que el bot tiene cargados, y permite restringir cada uno a
 *  canales del servidor seleccionado. Sin canales = funciona en cualquiera.
 *  Se muestra dentro de las pestañas de B.E.L.L. */
export default function Commands({ kind }: { kind: "slash" | "events" }) {
  const guildId = useGuildId();
  const [data,    setData]    = useState<CommandChannelsDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  /** Comando que se está guardando ahora mismo. */
  const [busy,    setBusy]    = useState<string | null>(null);
  const [flash,   setFlash]   = useState<{ name: string; text: string } | null>(null);
  /** Comando cuya descripción se está editando, y el borrador. */
  const [editing, setEditing] = useState<{ name: string; text: string } | null>(null);

  useEffect(() => {
    setData(null);
    if (!guildId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    request<CommandChannelsDto>(`/commands?guildId=${encodeURIComponent(guildId)}`)
      .then((res) => {
        if (cancelled) return;
        if (res.success && res.data) setData(res.data);
        else setError(res.error ?? "No se pudieron cargar los comandos.");
      })
      .catch(() => !cancelled && setError("Error de red."))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [guildId]);

  /** Canales agrupados por categoría, en el orden de Discord. */
  const groups = useMemo(() => {
    const map = new Map<string, { id: string; name: string }[]>();
    for (const ch of data?.channels ?? []) {
      const key = ch.categoryName ?? "";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(ch);
    }
    return [...map.entries()];
  }, [data]);

  const channelName = (id: string) => data?.channels.find((c) => c.id === id)?.name;

  /** Guarda la lista completa de canales de un comando. */
  async function assign(name: string, channelIds: string[]) {
    if (!data) return;
    const before = data;
    // Optimista: se ve al instante y se revierte si falla.
    setData({ ...data, commands: data.commands.map((c) => (c.name === name ? { ...c, channelIds } : c)) });
    setBusy(name);
    setError(null);
    const res = await request<{ channelIds: string[] }>(`/commands/${encodeURIComponent(name)}/channels`, {
      method: "PUT",
      body:   JSON.stringify({ guildId, channelIds } satisfies CommandChannelsRequest),
    }).catch(() => null);
    setBusy(null);
    if (res?.success) {
      setFlash({ name, text: "Guardado" });
      setTimeout(() => setFlash((f) => (f?.name === name ? null : f)), 1500);
    } else {
      setData(before);
      setError(res?.error ?? "No se pudo guardar.");
    }
  }

  async function saveDescription(name: string, description: string | null) {
    if (!data) return;
    setBusy(name);
    setError(null);
    const res = await request<{ descriptionOverride: string | null }>(`/commands/${encodeURIComponent(name)}/description`, {
      method: "PUT",
      body:   JSON.stringify({ description } satisfies CommandDescriptionRequest),
    }).catch(() => null);
    setBusy(null);
    if (res?.success && res.data) {
      const override = res.data.descriptionOverride;
      setData((d) => d && {
        ...d,
        commands: d.commands.map((c) => (c.name === name ? { ...c, descriptionOverride: override } : c)),
      });
      setEditing(null);
      setFlash({ name, text: "Guardado" });
      setTimeout(() => setFlash((f) => (f?.name === name ? null : f)), 1500);
    } else {
      setError(res?.error ?? "No se pudo guardar la descripción.");
    }
  }

  // "events" junta las detecciones del chat ("message") y los anuncios ("announce").
  const commands = (data?.commands ?? []).filter((c) => (kind === "slash" ? c.kind === "slash" : c.kind !== "slash"));
  const restricted = commands.filter((c) => c.channelIds.length > 0).length;
  const isSlash = kind === "slash";
  const noun = isSlash ? "comando" : "evento";

  return (
    <>
      {error && <p className="error-banner" style={{ margin: "0 0 12px" }}>{error}</p>}

      <div>
        {loading ? (
          <p className="muted">Cargando…</p>
        ) : commands.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">{isSlash ? "⌨️" : "💬"}</div>
            <p className="empty-title">No hay {noun}s registrados</p>
            <p className="muted">El bot guarda esta lista cada vez que arranca.</p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 760 }}>
            <p className="muted" style={{ fontSize: 13, margin: 0 }}>
              {commands.length} {noun}{commands.length !== 1 ? "s" : ""} · {restricted} con canal asignado
            </p>
            {isSlash ? (
              <>
                <p className="muted" style={{ fontSize: 13, margin: 0 }}>
                  Si agregas canales, el comando solo funciona en ellos (y en sus hilos). Fuera de esos canales,
                  el bot lo rechaza con un aviso. Sin canales, funciona en cualquiera.
                </p>
                <p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>
                  Las descripciones se aplican a todos los servidores del bot y Discord las muestra después de que
                  el bot se reinicia. Puede que haya que recargar Discord (Ctrl+R) para verlas.
                </p>
              </>
            ) : (
              <>
                <p className="muted" style={{ fontSize: 13, margin: 0 }}>
                  <b>Detección en el chat:</b> eventos que el bot detecta en los mensajes, sin comando. Si agregas
                  canales, solo reacciona en ellos (y en sus hilos); en el resto responde con un aviso que nombra los
                  canales permitidos. Sin canales, reacciona en cualquiera.
                </p>
                <p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>
                  <b>Anuncio:</b> el bot publica un mensaje por su cuenta cuando pasa algo. Sus canales son dónde lo
                  publica. Sin canales, está desactivado.
                </p>
              </>
            )}
            {data && data.channels.length === 0 && (
              <p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>
                Todavía no hay canales guardados para este servidor. El bot los registra al conectarse.
              </p>
            )}
            {commands.map((c) => {
              return (
                <div
                  key={c.name}
                  style={{
                    display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap",
                    background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10,
                    padding: "12px 16px",
                  }}
                >
                  <div style={{ flex: "1 1 240px", minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontFamily: "monospace", fontSize: 14, fontWeight: 700 }}>
                        {c.kind === "slash" ? `/${c.name}` : c.name}
                      </span>
                      {c.kind !== "slash" && (
                        <span
                          className="muted"
                          title={c.kind === "announce"
                            ? "El bot publica este mensaje por su cuenta en los canales elegidos"
                            : "No es un comando: el bot lo detecta en los mensajes del chat"}
                          style={{ fontSize: 11, border: "1px solid var(--border)", borderRadius: 999, padding: "0 8px" }}
                        >
                          {c.kind === "announce" ? "Anuncio" : "Detección en el chat"}
                        </span>
                      )}
                      {c.descriptionOverride && (
                        <span className="muted" style={{ fontSize: 11, border: "1px solid var(--border)", borderRadius: 999, padding: "0 8px" }}>
                          Personalizada
                        </span>
                      )}
                    </div>
                    {editing?.name === c.name ? (
                      <form
                        onSubmit={(e) => { e.preventDefault(); saveDescription(c.name, editing.text); }}
                        style={{ display: "flex", flexDirection: "column", gap: 6 }}
                      >
                        <input
                          autoFocus
                          aria-label={`Descripción de /${c.name}`}
                          value={editing.text}
                          maxLength={100}
                          onChange={(e) => setEditing({ name: c.name, text: e.target.value })}
                          onKeyDown={(e) => { if (e.key === "Escape") setEditing(null); }}
                        />
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span className="muted" style={{ fontSize: 12, flex: 1 }}>{editing.text.trim().length}/100</span>
                          <button type="button" className="ghost" onClick={() => setEditing(null)} disabled={busy === c.name}>
                            Cancelar
                          </button>
                          <button type="submit" disabled={busy === c.name || editing.text.trim().length === 0}>
                            Guardar
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                        <span className="muted" style={{ fontSize: 13 }}>
                          {(c.descriptionOverride ?? c.description) || "Sin descripción"}
                        </span>
                        {c.kind === "slash" && <button
                          type="button"
                          className="icon-btn"
                          onClick={() => setEditing({ name: c.name, text: c.descriptionOverride ?? c.description })}
                          aria-label={`Editar la descripción de /${c.name}`}
                          style={{ padding: "0 6px", fontSize: 12 }}
                        >
                          ✏️ Editar
                        </button>}
                        {c.descriptionOverride && (
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => saveDescription(c.name, null)}
                            disabled={busy === c.name}
                            title={`Original: ${c.description}`}
                            style={{ padding: "0 6px", fontSize: 12 }}
                          >
                            ↺ Restaurar original
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div style={{ flex: "0 1 300px", display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                      {c.channelIds.length === 0 ? (
                        <span className="muted" style={{ fontSize: 13 }}>
                          {c.kind === "announce" ? "Desactivado (sin canal)" : "Cualquier canal"}
                        </span>
                      ) : (
                        c.channelIds.map((id) => {
                          const name = channelName(id);
                          return (
                            <span
                              key={id}
                              style={{
                                display: "inline-flex", alignItems: "center", gap: 4,
                                padding: "2px 4px 2px 10px", borderRadius: 999, fontSize: 13,
                                border: "1px solid var(--border)",
                                background: "var(--primary-soft, rgba(88,101,242,0.12))",
                              }}
                            >
                              {name ? `# ${name}` : `Canal eliminado (${id})`}
                              <button
                                type="button"
                                className="icon-btn"
                                disabled={busy === c.name}
                                onClick={() => assign(c.name, c.channelIds.filter((x) => x !== id))}
                                aria-label={`Quitar ${name ? "#" + name : "canal eliminado"} de ${c.name}`}
                                title="Quitar"
                                style={{ padding: "0 6px", fontSize: 14, lineHeight: 1 }}
                              >
                                ×
                              </button>
                            </span>
                          );
                        })
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <select
                        aria-label={`Agregar canal a ${c.name}`}
                        value=""
                        disabled={busy === c.name}
                        onChange={(e) => e.target.value && assign(c.name, [...c.channelIds, e.target.value])}
                      >
                        <option value="">{c.kind === "announce" ? "+ Publicar en…" : "+ Agregar canal…"}</option>
                        {groups.map(([category, chans]) => {
                          const free = chans.filter((ch) => !c.channelIds.includes(ch.id));
                          if (!free.length) return null;
                          const opts = free.map((ch) => <option key={ch.id} value={ch.id}># {ch.name}</option>);
                          return category ? <optgroup key={category} label={category}>{opts}</optgroup> : opts;
                        })}
                      </select>
                      {c.channelIds.length > 0 && (
                        <button
                          type="button"
                          className="ghost"
                          disabled={busy === c.name}
                          onClick={() => assign(c.name, [])}
                          title={c.kind === "announce" ? "Desactivar el anuncio" : "Permitir en cualquier canal"}
                          style={{ whiteSpace: "nowrap", padding: "8px 10px", fontSize: 12 }}
                        >
                          Quitar todos
                        </button>
                      )}
                    </div>
                    <span className="muted" style={{ fontSize: 12, minHeight: 16 }}>
                      {busy === c.name ? "Guardando…" : flash?.name === c.name ? flash.text : ""}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
