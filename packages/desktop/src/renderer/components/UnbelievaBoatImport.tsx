import { useEffect, useMemo, useState } from "react";
import type { ItemDto } from "@nul/shared";
import { request } from "../hooks/useApi.js";

/** Lo que se importará al crear el usuario. */
export interface UnbelievaBoatImportValue {
  /** cash + bank en UnbelievaBoat. */
  total: number;
  /** Items de NUL a agregar al inventario (pueden repetirse; el server suma). */
  items: { itemId: string; quantity: number }[];
}

type UnbelievaBoatUser = Extract<
  Awaited<ReturnType<Window["api"]["unbelievaboat"]["getUser"]>>,
  { success: true }
>["data"];

const NOT_FOUND = "No se encontró nada en UnbelievaBoat.";
const SNOWFLAKE = /^\d{17,20}$/;
const norm = (s: string) => s.trim().toLocaleLowerCase();

/** Vista previa del dinero e inventario que la persona tiene en UnbelievaBoat.
 *  La consulta la hace el proceso principal de Electron con el token guardado
 *  en Ajustes; el emparejamiento se hace aquí.
 *  Los items se emparejan por nombre con el catálogo de NUL; los que no
 *  coinciden quedan para que se elija su reemplazo o se omitan.
 *  `onChange(null)` = no importar nada. */
export default function UnbelievaBoatImport({ guildId, discordId, onChange }: {
  guildId:   string;
  discordId: string;
  onChange:  (value: UnbelievaBoatImportValue | null) => void;
}) {
  const [nulItems, setNulItems] = useState<ItemDto[]>([]);
  const [data,     setData]     = useState<UnbelievaBoatUser | null>(null);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState<string | null>(null);
  const [enabled,  setEnabled]  = useState(true);
  /** Item de UnbelievaBoat → item de NUL ("" = no importar). */
  const [mapping,  setMapping]  = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    request<ItemDto[]>(`/economy/items?guildId=${encodeURIComponent(guildId)}`)
      .then((r) => !cancelled && r.success && r.data && setNulItems(r.data))
      .catch(() => {});
    return () => { cancelled = true; };
  }, [guildId]);

  useEffect(() => {
    setData(null);
    setError(null);
    if (!SNOWFLAKE.test(discordId)) return;
    let cancelled = false;
    // Espera un poco por si el ID se está escribiendo a mano.
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        // `?.`: con un preload viejo (sin `unbelievaboat`) no debe romper.
        const r = await window.api?.unbelievaboat?.getUser(guildId, discordId);
        if (cancelled) return;
        if (r?.success) setData(r.data);
        // Sin token se avisa; cualquier otro error o timeout = no hay nada.
        else setError(r && r.noToken ? r.error : NOT_FOUND);
      } catch {
        if (!cancelled) setError(NOT_FOUND);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 400);
    return () => { cancelled = true; clearTimeout(t); };
  }, [guildId, discordId]);

  const byName = useMemo(() => new Map(nulItems.map((it) => [norm(it.name), it.id])), [nulItems]);

  // Emparejamiento automático por nombre al llegar los datos (o el catálogo).
  useEffect(() => {
    if (!data) { setMapping({}); return; }
    setMapping(Object.fromEntries(data.items.map((it) => [it.itemId, byName.get(norm(it.name)) ?? ""])));
  }, [data, byName]);

  useEffect(() => {
    if (!enabled || !data) { onChange(null); return; }
    onChange({
      total: data.total,
      items: data.items
        .filter((it) => mapping[it.itemId])
        .map((it) => ({ itemId: mapping[it.itemId], quantity: it.quantity })),
    });
  }, [enabled, data, mapping, onChange]);

  if (!SNOWFLAKE.test(discordId)) return null;

  const sorted = data
    ? [...data.items].sort((a, b) =>
        Number(byName.has(norm(a.name))) - Number(byName.has(norm(b.name))) || a.name.localeCompare(b.name))
    : [];
  const unmatched = data ? data.items.filter((it) => !byName.has(norm(it.name))).length : 0;

  return (
    <div style={st.box}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <strong style={{ fontSize: 14 }}>UnbelievaBoat</strong>
        {data && (
          <label style={st.check}>
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            Importar
          </label>
        )}
      </div>

      {loading ? (
        <p className="muted" style={st.note}>Consultando UnbelievaBoat…</p>
      ) : error ? (
        <p className="muted" style={st.note}>{error}</p>
      ) : data && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, opacity: enabled ? 1 : 0.5 }}>
          <p style={{ fontSize: 13, margin: 0 }}>
            🪙 <strong>{data.total.toLocaleString("es-CL")}</strong>
            <span className="muted"> (efectivo {data.cash.toLocaleString("es-CL")} · banco {data.bank.toLocaleString("es-CL")})</span>
          </p>

          {sorted.length === 0 ? (
            <p className="muted" style={st.note}>No tiene items en UnbelievaBoat.</p>
          ) : (
            <>
              {unmatched > 0 && (
                <p className="muted" style={st.note}>
                  {unmatched} item{unmatched !== 1 ? "s" : ""} sin equivalente en NUL: elige un reemplazo o déjalo en “No importar”.
                </p>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 220, overflowY: "auto" }}>
                {sorted.map((it) => {
                  const auto = byName.has(norm(it.name));
                  return (
                    <div key={it.itemId} style={st.row}>
                      <span style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
                        {it.emoji && <span style={{ marginRight: 4 }}>{it.emoji}</span>}
                        {it.name} <span className="muted">×{it.quantity}</span>
                        {!auto && <span style={st.tag}>sin equivalente</span>}
                      </span>
                      <span className="muted" aria-hidden>→</span>
                      <select
                        value={mapping[it.itemId] ?? ""}
                        disabled={!enabled}
                        onChange={(e) => setMapping((m) => ({ ...m, [it.itemId]: e.target.value }))}
                        aria-label={`Item de NUL para ${it.name}`}
                        style={{ width: "45%", fontSize: 13 }}
                      >
                        <option value="">— No importar —</option>
                        {nulItems.map((n) => (
                          <option key={n.id} value={n.id}>{n.emoji ? `${n.emoji} ` : ""}{n.name}</option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const st: Record<string, React.CSSProperties> = {
  box:   { border: "1px solid var(--border)", borderRadius: 8, padding: 12, display: "flex", flexDirection: "column", gap: 10 },
  check: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, margin: 0, cursor: "pointer" },
  note:  { fontSize: 12, margin: 0 },
  row:   { display: "flex", alignItems: "center", gap: 8 },
  tag:   { marginLeft: 6, fontSize: 11, padding: "1px 6px", borderRadius: 999, border: "1px solid var(--border)", color: "var(--text-muted)" },
};
