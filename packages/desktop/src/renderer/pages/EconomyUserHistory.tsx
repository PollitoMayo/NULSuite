import { useEffect, useState } from "react";
import { useApi } from "../hooks/useApi.js";
import type { EconomyTransactionDto, EconomyUserDto, TransactionKind } from "@nul/shared";

interface Props {
  user:   EconomyUserDto;
  onBack: () => void;
}

type HistoryPage = { rows: EconomyTransactionDto[]; total: number; limit: number; offset: number };

const PAGE_SIZE = 50;

const KIND_LABEL: Record<TransactionKind, string> = {
  WORK:   "Trabajo",
  CRIME:  "Crimen",
  BUY:    "Compra",
  USE:    "Uso",
  REWARD: "Recompensa",
};

const KIND_EMOJI: Record<TransactionKind, string> = {
  WORK:   "🔨",
  CRIME:  "🎲",
  BUY:    "🛒",
  USE:    "✨",
  REWARD: "🎁",
};

export default function EconomyUserHistory({ user, onBack }: Props) {
  const { data, loading, error, call } = useApi<HistoryPage>();
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    call(`/economy/users/${user.id}/history?limit=${PAGE_SIZE}&offset=${offset}`);
  }, [user.id, offset]);

  const page    = data ?? { rows: [], total: 0, limit: PAGE_SIZE, offset: 0 };
  const total   = page.total;
  const rows    = page.rows;
  const hasPrev = offset > 0;
  const hasNext = offset + rows.length < total;
  const subtitle = loading
    ? "Cargando…"
    : `${total} movimiento${total !== 1 ? "s" : ""}`;

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, overflow: "hidden" }}>
      <div className="page-header">
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <button className="ghost" onClick={onBack}>← Volver</button>
          <div>
            <p className="page-title">Historial · {user.username}</p>
            <p className="page-subtitle">{subtitle} · Balance: 🪙 {user.money}</p>
          </div>
        </div>
      </div>

      {error && <p className="error-banner">{error}</p>}

      <div style={{ flex: 1, overflowY: "auto", padding: "24px 28px" }}>
        {loading && !rows.length ? (
          <div className="empty-state"><p className="muted">Cargando…</p></div>
        ) : rows.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">📜</div>
            <p className="empty-title">Sin actividad todavía</p>
            <p className="muted" style={{ fontSize: 13 }}>
              Acá aparecerán los movimientos (/chambear, /nul crime, comprar, usar, recompensa).
            </p>
          </div>
        ) : (
          <div style={s.list}>
            {rows.map((r) => {
              const positive = r.moneyDelta > 0;
              const negative = r.moneyDelta < 0;
              const money = r.moneyDelta !== 0
                ? <span style={{
                    color: positive ? "var(--success)" : negative ? "var(--danger)" : "var(--text)",
                    fontWeight: 700,
                  }}>{positive ? "+" : ""}{r.moneyDelta} 🪙</span>
                : null;
              const itemLine = r.item
                ? `${r.item.emoji || "📦"} ${r.item.name} × ${r.itemQuantity}`
                : null;
              return (
                <div key={r.id} style={s.row}>
                  <span style={s.icon}>{KIND_EMOJI[r.kind]}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={s.rowTop}>
                      <span style={s.kind}>{KIND_LABEL[r.kind]}</span>
                      {r.note && <span style={s.note}>· {r.note}</span>}
                    </div>
                    <div style={s.sub}>
                      {itemLine && <span>{itemLine}</span>}
                      {r.fromUsername && (
                        <span>
                          {r.kind === "REWARD" ? "Entregada por " : "De "}
                          <strong>@{r.fromUsername}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={s.right}>
                    {money}
                    <span style={s.date}>{new Date(r.createdAt).toLocaleString("es-CL")}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {rows.length > 0 && (
        <div style={s.pager}>
          <button className="ghost" disabled={!hasPrev} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>← Anterior</button>
          <span className="muted" style={{ fontSize: 13 }}>
            {offset + 1}–{offset + rows.length} de {total}
          </span>
          <button className="ghost" disabled={!hasNext} onClick={() => setOffset(offset + PAGE_SIZE)}>Siguiente →</button>
        </div>
      )}
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  list:   { display: "flex", flexDirection: "column", gap: 8 },
  row:    { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: 12, display: "flex", gap: 12, alignItems: "center" },
  icon:   { fontSize: 20 },
  rowTop: { display: "flex", gap: 6, alignItems: "baseline" },
  kind:   { fontSize: 13, fontWeight: 700 },
  note:   { fontSize: 12, color: "var(--text-muted)" },
  sub:    { fontSize: 12, color: "var(--text-muted)", display: "flex", flexWrap: "wrap", gap: 12, marginTop: 2 },
  right:  { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 },
  date:   { fontSize: 11, color: "var(--text-muted)" },
  pager:  { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 28px", borderTop: "1px solid var(--border)", background: "var(--surface)" },
};
