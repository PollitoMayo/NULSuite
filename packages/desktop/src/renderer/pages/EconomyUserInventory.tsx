import { FormEvent, useEffect, useState } from "react";
import { useApi, request } from "../hooks/useApi.js";
import { useGuildId } from "../hooks/useGuildId.js";
import DiscordMarkdown from "../components/DiscordMarkdown.js";
import type {
  EconomyUserDto,
  InventoryEntryDto,
  InventoryMutationRequest,
  ItemDto,
} from "@nul/shared";

interface Props {
  user:   EconomyUserDto;
  onBack: () => void;
}

export default function EconomyUserInventory({ user, onBack }: Props) {
  const { data, loading, error, call } = useApi<InventoryEntryDto[]>();
  const [showAdd, setShowAdd] = useState(false);

  useEffect(() => { refresh(); }, [user.id]);
  function refresh() { call(`/economy/users/${user.id}/inventory`); }

  async function mutate(itemId: string, delta: number) {
    const res = await request<unknown>(`/economy/users/${user.id}/inventory`, {
      method: "POST",
      body:   JSON.stringify({ itemId, delta } satisfies InventoryMutationRequest),
    });
    if (res.success) refresh();
    else alert(res.error ?? "Error");
  }

  const entries = data ?? [];
  const totalItems = entries.reduce((n, e) => n + e.quantity, 0);
  const subtitle = loading
    ? "Cargando…"
    : `${entries.length} item${entries.length !== 1 ? "s" : ""} distinto${entries.length !== 1 ? "s" : ""} · ${totalItems} en total`;

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, overflow: "hidden" }}>
      <div className="page-header">
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <button className="ghost" onClick={onBack}>← Volver</button>
          <div>
            <p className="page-title">Inventario · {user.username}</p>
            <p className="page-subtitle">{subtitle} · Balance: 🪙 {user.money}</p>
          </div>
        </div>
        <button onClick={() => setShowAdd(true)}>+ Añadir Item</button>
      </div>

      {error && <p className="error-banner">{error}</p>}

      <div style={{ flex: 1, overflowY: "auto", padding: "24px 28px" }}>
        {loading ? (
          <div className="empty-state"><p className="muted">Cargando…</p></div>
        ) : entries.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">🎒</div>
            <p className="empty-title">Inventario vacío</p>
            <p className="muted" style={{ fontSize: 13 }}>Añade un item manualmente o espera a que el usuario compre uno con /nul comprar.</p>
          </div>
        ) : (
          <div style={s.list}>
            {entries.map((e) => {
              if (!e.item) return null;
              return (
                <div key={e.id} style={s.row}>
                  <span style={s.emoji}>{e.item.emoji || "📦"}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={s.name}>{e.item.name}</p>
                    {e.item.description && (
                      <div style={s.desc}><DiscordMarkdown source={e.item.description} /></div>
                    )}
                  </div>
                  <div style={s.qtyBlock}>
                    <span style={s.qty}>× {e.quantity}</span>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button className="ghost icon-btn" title="Quitar 1" onClick={() => mutate(e.itemId, -1)}>−</button>
                      <button className="ghost icon-btn" title="Añadir 1" onClick={() => mutate(e.itemId, 1)}>+</button>
                      <button className="ghost icon-btn" style={{ color: "var(--danger)" }} title="Vaciar"
                        onClick={() => { if (confirm(`¿Eliminar todos los ${e.item!.name}?`)) mutate(e.itemId, -e.quantity); }}>🗑</button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showAdd && <AddItemModal user={user} onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); refresh(); }} />}
    </div>
  );
}

function AddItemModal({ user, onClose, onSaved }: {
  user:     EconomyUserDto;
  onClose:  () => void;
  onSaved:  () => void;
}) {
  const guildId = useGuildId();
  const { data: items, call } = useApi<ItemDto[]>();
  const [itemId,   setItemId]   = useState("");
  const [quantity, setQuantity] = useState(1);
  const [saving,   setSaving]   = useState(false);
  const [err,      setErr]      = useState<string | null>(null);
  const [query,    setQuery]    = useState("");

  useEffect(() => { call(`/economy/items?guildId=${encodeURIComponent(guildId)}`); }, [guildId]);

  const list     = items ?? [];
  const filtered = query
    ? list.filter((it) => it.name.toLowerCase().includes(query.toLowerCase()))
    : list;
  const selected = list.find((it) => it.id === itemId) ?? null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!itemId || quantity < 1) return;
    setSaving(true); setErr(null);
    const res = await request<unknown>(`/economy/users/${user.id}/inventory`, {
      method: "POST",
      body:   JSON.stringify({ itemId, delta: quantity } satisfies InventoryMutationRequest),
    });
    setSaving(false);
    if (res.success) onSaved();
    else setErr(res.error ?? "Error");
  }

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header"><h2>Añadir item al inventario</h2><button className="ghost" onClick={onClose}>✕</button></div>
        <div className="modal-body">
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <label>Buscar item</label>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filtra por nombre…" autoFocus />
            </div>

            <div style={s.picker}>
              {filtered.length === 0 ? (
                <p className="muted" style={{ fontSize: 13, padding: 8, margin: 0 }}>No hay items que coincidan.</p>
              ) : filtered.map((it) => (
                <div
                  key={it.id}
                  onClick={() => setItemId(it.id)}
                  style={{ ...s.pickerRow, background: it.id === itemId ? "var(--border)" : "transparent" }}
                >
                  <span style={s.emoji}>{it.emoji || "📦"}</span>
                  <span style={{ flex: 1, fontSize: 13 }}>{it.name}</span>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>🪙 {it.price}</span>
                </div>
              ))}
            </div>

            <div>
              <label>Cantidad</label>
              <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))} />
            </div>

            {err && <p style={{ color: "var(--danger)", fontSize: 13 }}>{err}</p>}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button type="button" className="ghost" onClick={onClose}>Cancelar</button>
              <button type="submit" disabled={saving || !selected}>
                {saving ? "Añadiendo…" : selected ? `Añadir ${quantity} × ${selected.name}` : "Elige un item"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  list:       { display: "flex", flexDirection: "column", gap: 10 },
  row:        { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: 14, display: "flex", gap: 14, alignItems: "flex-start" },
  emoji:      { fontSize: 24, lineHeight: 1 },
  name:       { fontSize: 15, fontWeight: 700, margin: 0 },
  desc:       { fontSize: 12, color: "var(--text-muted)", lineHeight: 1.5, marginTop: 4 },
  qtyBlock:   { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 },
  qty:        { fontSize: 15, fontWeight: 700 },
  picker:     { maxHeight: 220, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 6, background: "var(--background)" },
  pickerRow:  { padding: "8px 10px", display: "flex", gap: 10, alignItems: "center", cursor: "pointer", borderBottom: "1px solid var(--border)" },
};
