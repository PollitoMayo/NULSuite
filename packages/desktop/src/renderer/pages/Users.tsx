import { FormEvent, useEffect, useState } from "react";
import { useApi, request } from "../hooks/useApi.js";
import { useGuildId } from "../hooks/useGuildId.js";
import type { EconomyUserDto, EconomyUserCreateRequest, EconomyUserUpdateRequest } from "@nul/shared";

/** Public alias so legacy callers (App.tsx view types) can still import it. */
export type User = EconomyUserDto;

interface Props {
  onCharacters: (user: EconomyUserDto) => void;
  onInventory:  (user: EconomyUserDto) => void;
  onHistory:    (user: EconomyUserDto) => void;
}

const AVATAR_COLORS = ["#5865f2", "#3ba55c", "#faa61a", "#ed4245", "#eb459e", "#00b0f4"];
function avatarColor(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export default function Users({ onCharacters, onInventory, onHistory }: Props) {
  const guildId = useGuildId();
  const { data, loading, error, call } = useApi<EconomyUserDto[]>();
  const [showAdd,   setShowAdd]   = useState(false);
  const [editing,   setEditing]   = useState<EconomyUserDto | null>(null);
  const [adjusting, setAdjusting] = useState<EconomyUserDto | null>(null);

  useEffect(() => { if (guildId) refresh(); }, [guildId]);
  function refresh() { call(`/economy/users?guildId=${encodeURIComponent(guildId)}`); }

  async function toggleActive(u: EconomyUserDto) {
    const res = await request<void>(`/economy/users/${u.id}`, {
      method: "PATCH",
      body:   JSON.stringify({ active: !u.active } satisfies EconomyUserUpdateRequest),
    });
    if (res.success) refresh();
    else alert(res.error ?? "Error");
  }

  async function handleDelete(u: EconomyUserDto) {
    if (!window.confirm(`¿Eliminar a ${u.username}? Perderá todo su inventario y dinero.`)) return;
    const res = await request<void>(`/economy/users/${u.id}`, { method: "DELETE" });
    if (res.success) refresh();
    else alert(res.error ?? "Error al eliminar");
  }

  const users = data ?? [];
  const subtitle = loading
    ? "Cargando…"
    : `${users.length} usuario${users.length !== 1 ? "s" : ""} registrado${users.length !== 1 ? "s" : ""}`;

  if (!guildId) {
    return (
      <div className="empty-state">
        <p className="empty-title">Falta configurar el Guild ID</p>
        <p className="muted">Ve a Ajustes y escribe el ID del servidor de Discord antes de usar esta sección.</p>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, overflow: "hidden" }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Usuarios</h1>
          <p className="page-subtitle">{subtitle}</p>
        </div>
        <button onClick={() => setShowAdd(true)}>+ Agregar Usuario</button>
      </div>

      {error && <p className="error-banner">{error}</p>}

      <div style={{ flex: 1, overflowY: "auto", padding: "24px 28px" }}>
        {loading ? (
          <div className="empty-state"><p className="muted">Cargando usuarios…</p></div>
        ) : users.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">👥</div>
            <p className="empty-title">No hay usuarios registrados</p>
            <p className="muted" style={{ fontSize: 13 }}>
              Los usuarios se registran automáticamente al usar /chambear o /nul crime.
              También puedes añadirlos manualmente.
            </p>
          </div>
        ) : (
          <div className="cards-grid">
            {users.map((user) => {
              const color    = avatarColor(user.username);
              const initials = user.username.slice(0, 2).toUpperCase();
              return (
                <div
                  key={user.id}
                  className="user-card"
                  style={{ opacity: user.active ? 1 : 0.55 }}
                  onClick={() => onCharacters(user)}
                >
                  <div className="user-card-header">
                    <div className="avatar" style={{ background: color }}>{initials}</div>
                    <div className="card-body">
                      <p className="card-name">
                        @{user.username}
                        {!user.active && <span style={s.inactiveTag}> · inactivo</span>}
                      </p>
                      <p className="card-sub">🪙 {user.money}</p>
                    </div>
                  </div>
                  <div className="user-card-actions">
                    <button className="icon-btn" data-tooltip="Inventario" onClick={(e) => { e.stopPropagation(); onInventory(user); }}>🎒</button>
                    <button className="icon-btn" data-tooltip="Historial" onClick={(e) => { e.stopPropagation(); onHistory(user); }}>📜</button>
                    <button className="icon-btn" data-tooltip="Dar / Quitar dinero" onClick={(e) => { e.stopPropagation(); setAdjusting(user); }}>💰</button>
                    <button className="icon-btn" data-tooltip={user.active ? "Desactivar" : "Activar"} onClick={(e) => { e.stopPropagation(); toggleActive(user); }}>
                      {user.active ? "💤" : "✅"}
                    </button>
                    <button className="icon-btn" data-tooltip="Editar" onClick={(e) => { e.stopPropagation(); setEditing(user); }}>✏️</button>
                    <button className="icon-btn" data-tooltip="Eliminar" onClick={(e) => { e.stopPropagation(); handleDelete(user); }}>🗑️</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showAdd   && <UserModal mode="create" guildId={guildId} onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); refresh(); }} />}
      {editing   && <UserModal mode="edit"   initial={editing} guildId={guildId} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
      {adjusting && <AdjustMoneyModal user={adjusting} onClose={() => setAdjusting(null)} onSaved={() => { setAdjusting(null); refresh(); }} />}
    </div>
  );
}

function UserModal({ mode, initial, guildId, onClose, onSaved }: {
  mode:    "create" | "edit";
  initial?: EconomyUserDto;
  guildId:  string;
  onClose:  () => void;
  onSaved:  () => void;
}) {
  const [discordId, setDiscordId] = useState(initial?.discordId ?? "");
  const [username,  setUsername]  = useState(initial?.username  ?? "");
  const [money,     setMoney]     = useState(initial?.money     ?? 0);
  const [saving,    setSaving]    = useState(false);
  const [err,       setErr]       = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true); setErr(null);
    const res = mode === "create"
      ? await request<EconomyUserDto>("/economy/users", {
          method: "POST",
          body:   JSON.stringify({ guildId, discordId, username, money } satisfies EconomyUserCreateRequest),
        })
      : await request<EconomyUserDto>(`/economy/users/${initial!.id}`, {
          method: "PATCH",
          body:   JSON.stringify({ username } satisfies EconomyUserUpdateRequest),
        });
    setSaving(false);
    if (res.success) onSaved();
    else setErr(res.error ?? "Error");
  }

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <h2>{mode === "create" ? "Nuevo usuario" : `Editar — @${initial!.username}`}</h2>
          <button className="ghost" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <label>Discord ID</label>
              <input
                value={discordId}
                onChange={(e) => setDiscordId(e.target.value)}
                disabled={mode === "edit"}
                required
                autoFocus={mode === "create"}
                style={{ fontFamily: "monospace" }}
                placeholder="123456789012345678"
              />
              <p style={s.hint}>Modo desarrollador → click derecho sobre el usuario → Copiar ID.</p>
            </div>
            <div>
              <label>@username</label>
              <div style={s.prefixWrap}>
                <span style={s.prefix}>@</span>
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value.replace(/^@/, ""))}
                  required
                  autoFocus={mode === "edit"}
                  style={s.prefixInput}
                />
              </div>
              <p style={s.hint}>El handle de Discord del usuario. Debe coincidir con la columna <code>user</code> del spreadsheet de personajes.</p>
            </div>
            {mode === "create" && (
              <div>
                <label>Balance inicial</label>
                <div style={s.prefixWrap}>
                  <span style={s.prefix}>🪙</span>
                  <input type="number" min={0} value={money} onChange={(e) => setMoney(Number(e.target.value))} style={s.prefixInput} />
                </div>
              </div>
            )}
            {err && <p style={{ color: "var(--danger)", fontSize: 13 }}>{err}</p>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button type="button" className="ghost" onClick={onClose}>Cancelar</button>
              <button type="submit" disabled={saving}>{saving ? "Guardando…" : mode === "create" ? "Crear" : "Guardar"}</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

function AdjustMoneyModal({ user, onClose, onSaved }: {
  user: EconomyUserDto; onClose: () => void; onSaved: () => void;
}) {
  const [delta,  setDelta]  = useState("");
  const [saving, setSaving] = useState(false);
  const [err,    setErr]    = useState<string | null>(null);

  const parsed  = Number(delta);
  const isValid = delta.trim() !== "" && delta.trim() !== "-" && Number.isFinite(parsed) && parsed !== 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!isValid) return;
    setSaving(true); setErr(null);
    const res = await request<EconomyUserDto>(`/economy/users/${user.id}`, {
      method: "PATCH",
      body:   JSON.stringify({ moneyDelta: parsed } satisfies EconomyUserUpdateRequest),
    });
    setSaving(false);
    if (res.success) onSaved();
    else setErr(res.error ?? "Error");
  }

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header"><h2>Dar / Quitar dinero — @{user.username}</h2><button className="ghost" onClick={onClose}>✕</button></div>
        <div className="modal-body">
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <p className="muted" style={{ fontSize: 13 }}>Balance actual: <strong>🪙 {user.money}</strong></p>
            <div>
              <label>Monto (positivo = dar, negativo = quitar)</label>
              <div style={s.prefixWrap}>
                <span style={s.prefix}>🪙</span>
                <input
                  type="number"
                  inputMode="numeric"
                  value={delta}
                  onChange={(e) => setDelta(e.target.value)}
                  placeholder="Ej: -100"
                  autoFocus
                  style={s.prefixInput}
                />
              </div>
            </div>
            {err && <p style={{ color: "var(--danger)", fontSize: 13 }}>{err}</p>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button type="button" className="ghost" onClick={onClose}>Cancelar</button>
              <button type="submit" disabled={saving || !isValid}>{saving ? "Aplicando…" : "Aplicar"}</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  hint:        { fontSize: 12, color: "var(--text-muted)", marginTop: 5 },
  inactiveTag: { fontSize: 11, color: "var(--text-muted)", fontWeight: 400 },
  prefixWrap:  { display: "flex", alignItems: "stretch" },
  prefix:      { background: "var(--border)", padding: "9px 10px", borderRadius: "6px 0 0 6px", border: "1px solid var(--border)", borderRight: "none", fontSize: 14, fontWeight: 600 },
  prefixInput: { borderRadius: "0 6px 6px 0", borderLeft: "none", flex: 1, minWidth: 0 },
};
