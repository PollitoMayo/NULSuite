import { useEffect, useMemo, useState } from "react";
import type { EconomyAdminsRequest, EconomyUserDto, GuildMemberDto } from "@nul/shared";
import { request } from "../hooks/useApi.js";
import { useGuildId } from "../hooks/useGuildId.js";

const sectionStyle = {
  background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10,
  padding: 20, display: "flex", flexDirection: "column", gap: 14, maxWidth: 560,
} as const;

/** Un miembro del guild (sincronizado por el bot), o un admin guardado que ya
 *  no está en el guild, para poder quitarlo. */
type Person = GuildMemberDto & { gone?: boolean };

function Avatar({ p, size }: { p: Person; size: number }) {
  const style = { width: size, height: size, borderRadius: "50%", flexShrink: 0 } as const;
  if (p.avatarUrl) return <img src={p.avatarUrl} alt="" style={style} />;
  return (
    <span
      aria-hidden
      style={{
        ...style, display: "inline-flex", alignItems: "center", justifyContent: "center",
        background: "var(--surface-hover)", fontSize: size * 0.45, fontWeight: 700,
      }}
    >
      {p.displayName.charAt(0).toUpperCase()}
    </span>
  );
}

/** Elige qué miembros del guild activo pueden usar comandos de moderación
 *  del bot (p. ej. /recompensa). Los miembros los sincroniza el bot en la
 *  base; el panel solo los lee del server. */
export default function AdminsSection() {
  const guildId = useGuildId();
  const [members,   setMembers]   = useState<GuildMemberDto[]>([]);
  const [adminRows, setAdminRows] = useState<EconomyUserDto[]>([]);
  /** Discord IDs. */
  const [selected,  setSelected]  = useState<Set<string>>(new Set());
  const [saved,     setSaved]     = useState<Set<string>>(new Set());
  const [filter,    setFilter]    = useState("");
  const [loading,   setLoading]   = useState(false);
  const [saving,    setSaving]    = useState(false);
  const [msg,       setMsg]       = useState<string | null>(null);
  const [error,     setError]     = useState<string | null>(null);

  function applyUsers(rows: EconomyUserDto[]) {
    const admins = rows.filter((u) => u.isAdmin);
    const ids = new Set(admins.map((u) => u.discordId));
    setAdminRows(admins);
    setSelected(ids);
    setSaved(ids);
  }

  useEffect(() => {
    setMembers([]);
    setAdminRows([]);
    setSelected(new Set());
    setSaved(new Set());
    if (!guildId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const g = encodeURIComponent(guildId);
    Promise.all([
      request<GuildMemberDto[]>(`/guild-members?guildId=${g}`),
      request<EconomyUserDto[]>(`/economy/users?guildId=${g}`),
    ])
      .then(([m, u]) => {
        if (cancelled) return;
        if (m.success && m.data) setMembers(m.data);
        if (u.success && u.data) applyUsers(u.data);
        setError((!m.success && m.error) || (!u.success && u.error) || null);
      })
      .catch(() => !cancelled && setError("Error de red."))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [guildId]);

  const people = useMemo<Person[]>(() => {
    const inGuild = new Set(members.map((m) => m.discordId));
    const gone: Person[] = adminRows
      .filter((u) => !inGuild.has(u.discordId))
      .map((u) => ({ discordId: u.discordId, username: u.username, displayName: u.username, avatarUrl: null, gone: true }));
    return [...members, ...gone];
  }, [members, adminRows]);

  const byId = useMemo(() => new Map(people.map((p) => [p.discordId, p])), [people]);
  const nameOf = (id: string) => byId.get(id)?.displayName ?? id;

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = q
      ? people.filter((p) =>
          p.displayName.toLowerCase().includes(q) ||
          p.username.toLowerCase().includes(q) ||
          p.discordId.includes(q))
      : people;
    // Admins guardados primero. Se ordena por lo guardado (no por lo marcado)
    // para que la lista no salte al hacer clic.
    return [...list].sort((a, b) => Number(saved.has(b.discordId)) - Number(saved.has(a.discordId)));
  }, [people, filter, saved]);

  const dirty = selected.size !== saved.size || [...selected].some((id) => !saved.has(id));
  const removing = [...saved].filter((id) => !selected.has(id));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    const res = await request<EconomyUserDto[]>("/economy/admins", {
      method: "PUT",
      body:   JSON.stringify({ guildId, discordIds: [...selected] } satisfies EconomyAdminsRequest),
    }).catch(() => null);
    setSaving(false);
    if (res?.success && res.data) {
      applyUsers(res.data);
      setMsg("Administradores guardados.");
      setTimeout(() => setMsg(null), 2000);
    } else {
      setError(res?.error ?? "No se pudo guardar.");
    }
  }

  return (
    <section style={sectionStyle}>
      <h3 style={{ margin: 0 }}>Administradores</h3>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        Miembros del servidor seleccionado que pueden usar comandos de moderación como
        <code> /recompensa</code>.
      </p>

      {!guildId ? (
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>Primero selecciona un bot arriba.</p>
      ) : loading ? (
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>Cargando miembros…</p>
      ) : people.length === 0 && !error ? (
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>
          Todavía no hay miembros guardados. El bot los registra al conectarse a este servidor.
        </p>
      ) : people.length === 0 ? null : (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ margin: 0 }}>Seleccionados</label>
            {selected.size === 0 ? (
              <p className="muted" style={{ fontSize: 13, margin: 0 }}>
                Nadie. Elige miembros en la lista de abajo.
              </p>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {[...selected].map((id) => {
                  const p = byId.get(id);
                  return (
                    <span
                      key={id}
                      style={{
                        display: "inline-flex", alignItems: "center", gap: 6,
                        padding: "3px 4px", borderRadius: 999, fontSize: 13,
                        border: `1px solid ${saved.has(id) ? "var(--border)" : "var(--primary, #5865F2)"}`,
                        background: "var(--primary-soft, rgba(88,101,242,0.12))",
                      }}
                    >
                      {p && <Avatar p={p} size={20} />}
                      {nameOf(id)}
                      {!saved.has(id) && <span className="muted" style={{ fontSize: 11 }}>(nuevo)</span>}
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => toggle(id)}
                        aria-label={`Quitar a ${nameOf(id)} de administradores`}
                        title="Quitar"
                        style={{ padding: "0 6px", fontSize: 14, lineHeight: 1 }}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
            {removing.length > 0 && (
              <p className="muted" style={{ fontSize: 12, margin: 0 }}>
                Se quitarán al guardar: {removing.map(nameOf).join(", ")}
              </p>
            )}
          </div>

          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Buscar por nombre o Discord ID"
          />
          <div
            role="listbox"
            aria-multiselectable="true"
            aria-label="Miembros del servidor"
            style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 320, overflowY: "auto" }}
          >
            {visible.map((p) => {
              const on = selected.has(p.discordId);
              return (
                <button
                  key={p.discordId}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => toggle(p.discordId)}
                  style={{
                    display: "flex", alignItems: "center", gap: 10,
                    padding: "7px 12px", borderRadius: 8, fontSize: 14, textAlign: "left",
                    color: "var(--text)",
                    border: `1px solid ${on ? "var(--primary, #5865F2)" : "var(--border)"}`,
                    background: on ? "var(--primary-soft, rgba(88,101,242,0.12))" : "transparent",
                  }}
                >
                  <Avatar p={p} size={28} />
                  <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                    <span>
                      {on ? "✓ " : ""}{p.displayName}
                      {p.gone && <span className="muted" style={{ fontSize: 12 }}> (ya no está en el servidor)</span>}
                    </span>
                    {p.displayName !== p.username && (
                      <span className="muted" style={{ fontSize: 12 }}>@{p.username}</span>
                    )}
                  </span>
                  <span style={{ fontFamily: "monospace", fontSize: 12, color: "var(--text-muted)" }}>
                    {p.discordId}
                  </span>
                </button>
              );
            })}
            {visible.length === 0 && (
              <p className="muted" style={{ fontSize: 13, margin: 0 }}>Nadie coincide con la búsqueda.</p>
            )}
          </div>
        </>
      )}

      {error && <p style={{ fontSize: 13, margin: 0, color: "var(--danger)" }}>{error}</p>}

      {guildId && !loading && people.length > 0 && (
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>
            {selected.size} administrador{selected.size !== 1 ? "es" : ""} · {members.length} miembros
          </p>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            {msg && <p style={{ fontSize: 13, margin: 0, color: "var(--text-muted)" }}>{msg}</p>}
            {dirty && (
              <button type="button" className="ghost" onClick={() => setSelected(new Set(saved))} disabled={saving}>
                Descartar
              </button>
            )}
            <button type="button" onClick={save} disabled={!dirty || saving}>
              {saving ? "Guardando…" : "Guardar"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
