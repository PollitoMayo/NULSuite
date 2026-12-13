import { useEffect, useState } from "react";
import { useApi, request } from "../hooks/useApi.js";
import { useGuildId } from "../hooks/useGuildId.js";
import ItemForm from "../components/ItemForm.js";
import DiscordMarkdown from "../components/DiscordMarkdown.js";
import type { ItemDto, ItemRequest } from "@nul/shared";

export default function Items() {
  const guildId = useGuildId();
  const { data, loading, error, call } = useApi<ItemDto[]>();
  const [showAdd, setShowAdd]   = useState(false);
  const [editing, setEditing]   = useState<ItemDto | null>(null);
  const [saving,  setSaving]    = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => { if (guildId) refresh(); }, [guildId]);

  function refresh() { call(`/economy/items?guildId=${encodeURIComponent(guildId)}`); }

  async function handleAdd(v: Omit<ItemRequest, "guildId">) {
    setSaving(true); setSaveError(null);
    const res = await request<ItemDto>("/economy/items", {
      method: "POST",
      body:   JSON.stringify({ guildId: guildId, ...v } satisfies ItemRequest),
    });
    setSaving(false);
    if (res.success) { setShowAdd(false); refresh(); }
    else setSaveError(res.error ?? "Error al crear");
  }

  async function handleEdit(v: Omit<ItemRequest, "guildId">) {
    if (!editing) return;
    setSaving(true); setSaveError(null);
    const res = await request<ItemDto>(`/economy/items/${editing.id}`, {
      method: "PUT",
      body:   JSON.stringify({ guildId: guildId, ...v } satisfies ItemRequest),
    });
    setSaving(false);
    if (res.success) { setEditing(null); refresh(); }
    else setSaveError(res.error ?? "Error al actualizar");
  }

  async function handleDelete(it: ItemDto) {
    if (!window.confirm(`¿Eliminar "${it.name}"? Se quitará también del inventario de los usuarios.`)) return;
    const res = await request<void>(`/economy/items/${it.id}`, { method: "DELETE" });
    if (res.success) refresh();
    else alert(res.error ?? "Error al eliminar");
  }

  const items = data ?? [];
  const subtitle = loading ? "Cargando…" : `${items.length} item${items.length !== 1 ? "s" : ""}`;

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
          <p className="page-title">Items</p>
          <p className="page-subtitle">{subtitle}</p>
        </div>
        <button onClick={() => { setSaveError(null); setShowAdd(true); }}>+ Agregar Item</button>
      </div>

      {error && <p className="error-banner">{error}</p>}

      <div style={{ flex: 1, overflowY: "auto", padding: "24px 28px" }}>
        {loading ? (
          <div className="empty-state"><p className="muted">Cargando…</p></div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">💰</div>
            <p className="empty-title">Sin items</p>
            <p className="muted" style={{ fontSize: 13 }}>Agrega el primer item del catálogo.</p>
          </div>
        ) : (
          <div style={s.grid}>
            {items.map((it) => (
              <div key={it.id} style={s.card} onClick={() => { setSaveError(null); setEditing(it); }}>
                <div style={s.cardHeader}>
                  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <span style={s.emoji}>{it.emoji || "📦"}</span>
                    <div>
                      <p style={s.name}>{it.name}</p>
                      <p style={s.meta}>{it.price} 🪙</p>
                    </div>
                  </div>
                  <button className="icon-btn" title="Eliminar"
                    onClick={(e) => { e.stopPropagation(); handleDelete(it); }}>🗑</button>
                </div>
                {it.description && (
                  <div style={s.desc}>
                    <DiscordMarkdown source={it.description} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {(showAdd || editing) && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && (showAdd ? setShowAdd(false) : setEditing(null))}>
          <div className="modal">
            <div className="modal-header">
              <h2>{editing ? `Editar — ${editing.name}` : "Nuevo Item"}</h2>
              <button className="ghost" onClick={() => { setShowAdd(false); setEditing(null); }}>✕</button>
            </div>
            <div className="modal-body">
              <ItemForm
                initial={editing ?? undefined}
                saving={saving}
                error={saveError}
                onSubmit={editing ? handleEdit : handleAdd}
                onClose={() => { setShowAdd(false); setEditing(null); }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  grid:       { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 14 },
  card:       { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: 16, cursor: "pointer", display: "flex", flexDirection: "column", gap: 10 },
  cardHeader: { display: "flex", justifyContent: "space-between", alignItems: "flex-start" },
  emoji:      { fontSize: 24 },
  name:       { fontSize: 15, fontWeight: 700 },
  meta:       { fontSize: 12, color: "var(--text-muted)", marginTop: 2 },
  desc:       { fontSize: 12, color: "var(--text-muted)", lineHeight: 1.5 },
};
