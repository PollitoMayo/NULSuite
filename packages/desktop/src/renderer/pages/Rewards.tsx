import { FormEvent, useEffect, useMemo, useState } from "react";
import { useApi, request } from "../hooks/useApi.js";
import { useGuildId } from "../hooks/useGuildId.js";
import DiscordMarkdown from "../components/DiscordMarkdown.js";
import type { ItemDto, RewardDto, RewardRequest, RewardItemInput } from "@nul/shared";

export default function Rewards() {
  const guildId = useGuildId();
  const { data, loading, error, call } = useApi<RewardDto[]>();
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<RewardDto | null>(null);

  useEffect(() => { if (guildId) refresh(); }, [guildId]);
  function refresh() { call(`/economy/rewards?guildId=${encodeURIComponent(guildId)}`); }

  async function handleDelete(r: RewardDto) {
    if (!window.confirm(`¿Eliminar la recompensa "${r.name}"?`)) return;
    const res = await request<void>(`/economy/rewards/${r.id}`, { method: "DELETE" });
    if (res.success) refresh();
    else alert(res.error ?? "Error al eliminar");
  }

  const rewards = data ?? [];
  const subtitle = loading
    ? "Cargando…"
    : `${rewards.length} recompensa${rewards.length !== 1 ? "s" : ""}`;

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
          <p className="page-title">Recompensas</p>
          <p className="page-subtitle">{subtitle}</p>
        </div>
        <button onClick={() => setShowAdd(true)}>+ Nueva Recompensa</button>
      </div>

      {error && <p className="error-banner">{error}</p>}

      <div style={{ flex: 1, overflowY: "auto", padding: "24px 28px" }}>
        {loading ? (
          <div className="empty-state"><p className="muted">Cargando…</p></div>
        ) : rewards.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">🎁</div>
            <p className="empty-title">Sin recompensas</p>
            <p className="muted" style={{ fontSize: 13 }}>
              Crea una recompensa para entregarla con <code>/nul recompensa</code> en Discord.
            </p>
          </div>
        ) : (
          <div style={s.grid}>
            {rewards.map((r) => (
              <div key={r.id} style={s.card} onClick={() => setEditing(r)}>
                <div style={s.cardHeader}>
                  <div>
                    <p style={s.name}>🎁 {r.name}</p>
                    <p style={s.meta}>
                      {r.money > 0 && <>🪙 {r.money}</>}
                      {r.money > 0 && r.items.length > 0 && " · "}
                      {r.items.length > 0 && <>{r.items.length} item{r.items.length !== 1 ? "s" : ""}</>}
                      {r.money === 0 && r.items.length === 0 && <span className="muted">(vacía)</span>}
                    </p>
                  </div>
                  <button
                    className="icon-btn"
                    title="Eliminar"
                    onClick={(e) => { e.stopPropagation(); handleDelete(r); }}
                  >🗑</button>
                </div>
                {r.description && (
                  <div style={s.desc}><DiscordMarkdown source={r.description} /></div>
                )}
                {r.items.length > 0 && (
                  <div style={s.itemList}>
                    {r.items.map((it) => (
                      <span key={it.id} style={s.itemChip}>
                        {it.item?.emoji || "📦"} {it.item?.name} × {it.quantity}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {(showAdd || editing) && (
        <RewardModal
          guildId={guildId}
          initial={editing ?? undefined}
          onClose={() => { setShowAdd(false); setEditing(null); }}
          onSaved={() => { setShowAdd(false); setEditing(null); refresh(); }}
        />
      )}
    </div>
  );
}

function RewardModal({ guildId, initial, onClose, onSaved }: {
  guildId: string;
  initial?: RewardDto;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { data: itemsData, call: fetchItems } = useApi<ItemDto[]>();
  const [name,  setName]   = useState(initial?.name ?? "");
  const [desc,  setDesc]   = useState(initial?.description ?? "");
  const [money, setMoney]  = useState(initial?.money ?? 0);
  const [entries, setEntries] = useState<RewardItemInput[]>(
    initial?.items.map((it) => ({ itemId: it.itemId, quantity: it.quantity })) ?? [],
  );
  const [saving, setSaving] = useState(false);
  const [err,    setErr]    = useState<string | null>(null);

  useEffect(() => { fetchItems(`/economy/items?guildId=${encodeURIComponent(guildId)}`); }, [guildId]);
  const items = itemsData ?? [];
  const itemById = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);

  function addEntry() {
    const notUsed = items.find((it) => !entries.some((e) => e.itemId === it.id));
    if (!notUsed) return;
    setEntries([...entries, { itemId: notUsed.id, quantity: 1 }]);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setErr("El nombre es obligatorio"); return; }
    setSaving(true); setErr(null);
    const body: RewardRequest = {
      guildId,
      name:        name.trim(),
      description: desc,
      money:       Math.max(0, money),
      items:       entries.filter((e) => e.itemId && e.quantity > 0),
    };
    const res = initial
      ? await request<RewardDto>(`/economy/rewards/${initial.id}`, { method: "PUT",  body: JSON.stringify(body) })
      : await request<RewardDto>("/economy/rewards",             { method: "POST", body: JSON.stringify(body) });
    setSaving(false);
    if (res.success) onSaved();
    else setErr(res.error ?? "Error");
  }

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <h2>{initial ? `Editar — ${initial.name}` : "Nueva recompensa"}</h2>
          <button className="ghost" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <label>Nombre</label>
              <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="Ej: Bienvenida" />
            </div>
            <div>
              <label>Descripción (opcional)</label>
              <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={2} placeholder="Qué celebra esta recompensa…" />
            </div>
            <div>
              <label>Dinero</label>
              <div style={s.prefixWrap}>
                <span style={s.prefix}>🪙</span>
                <input
                  type="number"
                  min={0}
                  value={money}
                  onChange={(e) => setMoney(Math.max(0, Number(e.target.value)))}
                  style={s.prefixInput}
                />
              </div>
            </div>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <label style={{ margin: 0 }}>Items</label>
                <button type="button" className="ghost" onClick={addEntry} disabled={entries.length >= items.length}>+ añadir item</button>
              </div>
              {entries.length === 0 ? (
                <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                  Esta recompensa no entrega items. Añade al menos uno o deja solo dinero.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                  {entries.map((entry, idx) => {
                    const current = itemById.get(entry.itemId);
                    const available = items.filter(
                      (it) => it.id === entry.itemId || !entries.some((e) => e.itemId === it.id),
                    );
                    return (
                      <div key={idx} style={s.itemRow}>
                        <select
                          value={entry.itemId}
                          onChange={(e) => {
                            const next = [...entries];
                            next[idx] = { ...entry, itemId: e.target.value };
                            setEntries(next);
                          }}
                          style={{ flex: 1 }}
                        >
                          {available.map((it) => (
                            <option key={it.id} value={it.id}>
                              {it.emoji ? `${it.emoji} ` : ""}{it.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={1}
                          value={entry.quantity}
                          onChange={(e) => {
                            const next = [...entries];
                            next[idx] = { ...entry, quantity: Math.max(1, Number(e.target.value)) };
                            setEntries(next);
                          }}
                          style={{ width: 80 }}
                        />
                        <button
                          type="button"
                          className="icon-btn"
                          title="Quitar"
                          onClick={() => setEntries(entries.filter((_, i) => i !== idx))}
                        >−</button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {err && <p style={{ color: "var(--danger)", fontSize: 13 }}>{err}</p>}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button type="button" className="ghost" onClick={onClose}>Cancelar</button>
              <button type="submit" disabled={saving}>{saving ? "Guardando…" : initial ? "Guardar" : "Crear"}</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  grid:        { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 14 },
  card:        { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: 16, cursor: "pointer", display: "flex", flexDirection: "column", gap: 10 },
  cardHeader:  { display: "flex", justifyContent: "space-between", alignItems: "flex-start" },
  name:        { fontSize: 15, fontWeight: 700 },
  meta:        { fontSize: 12, color: "var(--text-muted)", marginTop: 2 },
  desc:        { fontSize: 12, color: "var(--text-muted)", lineHeight: 1.5 },
  itemList:    { display: "flex", flexWrap: "wrap", gap: 6 },
  itemChip:    { fontSize: 11, padding: "3px 8px", background: "var(--border)", borderRadius: 999 },
  itemRow:     { display: "flex", gap: 8, alignItems: "center" },
  prefixWrap:  { display: "flex", alignItems: "stretch" },
  prefix:      { background: "var(--border)", padding: "9px 10px", borderRadius: "6px 0 0 6px", border: "1px solid var(--border)", borderRight: "none", fontSize: 14, fontWeight: 600 },
  prefixInput: { borderRadius: "0 6px 6px 0", borderLeft: "none", flex: 1, minWidth: 0 },
};
