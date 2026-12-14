import { FormEvent, useEffect, useState } from "react";
import { useApi, request } from "../hooks/useApi.js";
import { useGuildId } from "../hooks/useGuildId.js";
import DiscordMarkdown from "../components/DiscordMarkdown.js";
import type {
  EconomyCommandBundleDto,
  EconomyCommandConfigRequest,
  EconomyCommandKind,
  EconomyCommandTextDto,
  EconomyCommandTextRequest,
  EconomyOutcome,
  InfoTextDto,
  InfoTextRequest,
} from "@nul/shared";

type Tab = "INFO" | EconomyCommandKind;

const TABS: { id: Tab; label: string }[] = [
  { id: "INFO",  label: "/info" },
  { id: "WORK",  label: "/nul work" },
  { id: "CRIME", label: "/nul crime" },
];

export default function EconomyCommands() {
  const guildId = useGuildId();
  const [tab, setTab] = useState<Tab>("INFO");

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
          <p className="page-title">B.E.L.L</p>
          <p className="page-subtitle">Configura los comandos que responde la asistente del server</p>
        </div>
      </div>

      <div style={{ padding: "0 28px", display: "flex", gap: 8, borderBottom: "1px solid var(--border)" }}>
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "" : "ghost"} onClick={() => setTab(t.id)}
            style={{ borderRadius: 0, borderBottom: tab === t.id ? "2px solid var(--accent)" : "2px solid transparent" }}>
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "24px 28px" }}>
        {tab === "INFO"
          ? <InfoPanel guildId={guildId} />
          : <CommandPanel kind={tab} guildId={guildId} />}
      </div>
    </div>
  );
}

function InfoPanel({ guildId }: { guildId: string }) {
  const { data, loading, error, call } = useApi<InfoTextDto[]>();
  const [draft, setDraft]           = useState("");
  const [saving, setSaving]         = useState(false);
  const [editingId, setEditingId]   = useState<string | null>(null);
  const [editDraft, setEditDraft]   = useState("");
  const [editSaving, setEditSaving] = useState(false);

  useEffect(() => { refresh(); /* eslint-disable-line react-hooks/exhaustive-deps */ }, [guildId]);
  function refresh() { call(`/info/texts?guildId=${encodeURIComponent(guildId)}`); }

  async function add() {
    if (!draft.trim()) return;
    setSaving(true);
    const res = await request<InfoTextDto>("/info/texts", {
      method: "POST",
      body:   JSON.stringify({ guildId, text: draft } satisfies InfoTextRequest),
    });
    setSaving(false);
    if (res.success) { setDraft(""); refresh(); }
    else alert(res.error ?? "Error");
  }

  function startEdit(t: InfoTextDto) {
    setEditingId(t.id);
    setEditDraft(t.text);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditDraft("");
  }

  async function saveEdit(id: string) {
    if (!editDraft.trim()) return;
    setEditSaving(true);
    const res = await request<InfoTextDto>(`/info/texts/${id}`, {
      method: "PUT",
      body:   JSON.stringify({ text: editDraft }),
    });
    setEditSaving(false);
    if (res.success) { cancelEdit(); refresh(); }
    else alert(res.error ?? "Error");
  }

  async function del(t: InfoTextDto) {
    if (!confirm("¿Eliminar este mensaje de la pool?")) return;
    const res = await request<void>(`/info/texts/${t.id}`, { method: "DELETE" });
    if (res.success) { if (editingId === t.id) cancelEdit(); refresh(); }
    else alert(res.error ?? "Error");
  }

  if (loading || !data) return <p className="muted">{error ?? "Cargando…"}</p>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <h3 style={{ margin: 0 }}>Agregar mensaje</h3>
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>
          Soporta <code>**negrita**</code>, <code>*cursiva*</code>, <code>__subrayado__</code>, <code>~~tachado~~</code>, <code>`código`</code>, <code>||spoiler||</code> y saltos de línea.
        </p>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              add();
            }
          }}
          rows={6}
          style={{ resize: "vertical", minHeight: 120, fontFamily: "inherit", lineHeight: 1.4 }}
        />
        {draft.trim() && (
          <div>
            <p className="muted" style={{ fontSize: 12, margin: "0 0 4px" }}>Vista previa:</p>
            <div style={{ background: "var(--background)", border: "1px solid var(--border)", borderRadius: 6, padding: "10px 12px", fontSize: 13 }}>
              <DiscordMarkdown source={draft} />
            </div>
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button onClick={add} disabled={saving || !draft.trim()}>
            {saving ? "Guardando…" : "Agregar a la pool"}
          </button>
        </div>
      </div>

      <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <h3 style={{ margin: 0 }}>Pool actual ({data.length})</h3>
        {data.length === 0 ? (
          <p className="muted" style={{ fontSize: 12 }}>
            Sin textos configurados — se usará la pool por defecto embebida en el bot.
          </p>
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {data.map((t) => (
              <li key={t.id} style={{ display: "flex", gap: 10, alignItems: "flex-start", background: "var(--background)", border: "1px solid var(--border)", borderRadius: 6, padding: "10px 12px" }}>
                {editingId === t.id ? (
                  <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
                    <textarea
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                          e.preventDefault();
                          saveEdit(t.id);
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          cancelEdit();
                        }
                      }}
                      rows={6}
                      style={{ resize: "vertical", minHeight: 120, fontFamily: "inherit", lineHeight: 1.4 }}
                    />
                    {editDraft.trim() && (
                      <div>
                        <p className="muted" style={{ fontSize: 12, margin: "0 0 4px" }}>Vista previa:</p>
                        <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 6, padding: "10px 12px", fontSize: 13 }}>
                          <DiscordMarkdown source={editDraft} />
                        </div>
                      </div>
                    )}
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                      <button className="ghost" onClick={cancelEdit} disabled={editSaving}>Cancelar</button>
                      <button onClick={() => saveEdit(t.id)} disabled={editSaving || !editDraft.trim() || editDraft === t.text}>
                        {editSaving ? "Guardando…" : "Guardar"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{ flex: 1, fontSize: 13 }}>
                      <DiscordMarkdown source={t.text} />
                    </div>
                    <button className="ghost icon-btn" onClick={() => startEdit(t)} title="Editar">✏️</button>
                    <button className="ghost icon-btn" style={{ color: "var(--danger)" }} onClick={() => del(t)} title="Eliminar">🗑</button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function CommandPanel({ kind, guildId }: { kind: EconomyCommandKind; guildId: string }) {
  const { data, loading, error, call } = useApi<EconomyCommandBundleDto>();
  useEffect(() => { refresh(); /* eslint-disable-line react-hooks/exhaustive-deps */ }, [kind, guildId]);
  function refresh() { call(`/economy/commands/${kind}?guildId=${encodeURIComponent(guildId)}`); }

  if (loading || !data) return <p className="muted">{error ?? "Cargando…"}</p>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <ConfigForm kind={kind} guildId={guildId} bundle={data} onSaved={refresh} />
      <TextList kind={kind} guildId={guildId} outcome="SUCCESS" texts={data.successTexts} onChanged={refresh} />
      {kind === "CRIME" && <TextList kind={kind} guildId={guildId} outcome="FAIL" texts={data.failTexts} onChanged={refresh} />}
    </div>
  );
}

function ConfigForm({ kind, guildId, bundle, onSaved }: {
  kind: EconomyCommandKind;
  guildId: string;
  bundle: EconomyCommandBundleDto;
  onSaved: () => void;
}) {
  const c = bundle.config;
  const [cooldown,  setCooldown]  = useState(c.cooldownSeconds);
  const [minPay,    setMinPay]    = useState(c.minPayout);
  const [maxPay,    setMaxPay]    = useState(c.maxPayout);
  const [successR,  setSuccessR]  = useState(c.successRate);
  const [minFine,   setMinFine]   = useState(c.minFine);
  const [maxFine,   setMaxFine]   = useState(c.maxFine);
  const [saving,    setSaving]    = useState(false);
  const [msg,       setMsg]       = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true); setMsg(null);
    const body: EconomyCommandConfigRequest = {
      cooldownSeconds: cooldown,
      minPayout:       minPay,
      maxPayout:       maxPay,
      successRate:     kind === "CRIME" ? successR : 100,
      minFine:         kind === "CRIME" ? minFine : 0,
      maxFine:         kind === "CRIME" ? maxFine : 0,
    };
    const res = await request<unknown>(`/economy/commands/${kind}?guildId=${encodeURIComponent(guildId)}`, {
      method: "PUT",
      body:   JSON.stringify(body),
    });
    setSaving(false);
    if (res.success) { setMsg("Guardado."); onSaved(); }
    else setMsg(res.error ?? "Error");
  }

  return (
    <form onSubmit={submit} style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
      <h3 style={{ margin: 0 }}>Configuración</h3>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
        <div><label>Cooldown (seg)</label><input type="number" min={0} value={cooldown} onChange={(e) => setCooldown(Number(e.target.value))} /></div>
        <div><label>Pago mínimo</label><CoinInput value={minPay} onChange={setMinPay} /></div>
        <div><label>Pago máximo</label><CoinInput value={maxPay} onChange={setMaxPay} /></div>
        {kind === "CRIME" && (
          <>
            <div><label>Éxito (%)</label><input type="number" min={0} max={100} value={successR} onChange={(e) => setSuccessR(Number(e.target.value))} /></div>
            <div><label>Multa mínima</label><CoinInput value={minFine} onChange={setMinFine} /></div>
            <div><label>Multa máxima</label><CoinInput value={maxFine} onChange={setMaxFine} /></div>
          </>
        )}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, alignItems: "center" }}>
        {msg && <p style={{ fontSize: 13, margin: 0, color: msg === "Guardado." ? "var(--text-muted)" : "var(--danger)" }}>{msg}</p>}
        <button type="submit" disabled={saving}>{saving ? "Guardando…" : "Guardar configuración"}</button>
      </div>
    </form>
  );
}

function CoinInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div style={{ display: "flex", alignItems: "stretch" }}>
      <span style={{ background: "var(--border)", padding: "9px 10px", borderRadius: "6px 0 0 6px", border: "1px solid var(--border)", borderRight: "none", fontSize: 14 }}>🪙</span>
      <input
        type="number"
        min={0}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ borderRadius: "0 6px 6px 0", borderLeft: "none", flex: 1, minWidth: 0 }}
      />
    </div>
  );
}

function TextList({ kind, guildId, outcome, texts, onChanged }: {
  kind: EconomyCommandKind;
  guildId: string;
  outcome: EconomyOutcome;
  texts: EconomyCommandTextDto[];
  onChanged: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  async function add() {
    if (!draft.trim()) return;
    setSaving(true);
    const res = await request<unknown>(`/economy/commands/${kind}/texts`, {
      method: "POST",
      body:   JSON.stringify({ guildId, outcome, text: draft.trim() } satisfies EconomyCommandTextRequest),
    });
    setSaving(false);
    if (res.success) { setDraft(""); onChanged(); }
    else alert(res.error ?? "Error");
  }

  async function del(t: EconomyCommandTextDto) {
    const res = await request<void>(`/economy/commands/${kind}/texts/${t.id}`, { method: "DELETE" });
    if (res.success) onChanged();
    else alert(res.error ?? "Error");
  }

  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
      <h3 style={{ margin: 0 }}>Textos de {outcome === "SUCCESS" ? "éxito" : "fracaso"}</h3>
      <p className="muted" style={{ fontSize: 12, margin: 0 }}>
        Placeholders disponibles: <code>{"{user}"}</code> (nombre del usuario) y <code>{"{amount}"}</code> (monto {outcome === "SUCCESS" ? "ganado" : "perdido"}).
      </p>

      <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              add();
            }
          }}
          placeholder="{user} hizo X y ganó {amount}…"
          rows={3}
          style={{ flex: 1, resize: "vertical", minHeight: 72, fontFamily: "inherit", lineHeight: 1.4 }}
        />
        <button onClick={add} disabled={saving || !draft.trim()}>Agregar</button>
      </div>

      {texts.length === 0 ? (
        <p className="muted" style={{ fontSize: 12 }}>Sin textos (se usará uno por defecto).</p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
          {texts.map((t) => (
            <li key={t.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", background: "var(--background)", border: "1px solid var(--border)", borderRadius: 6, padding: "8px 10px" }}>
              <span style={{ flex: 1, fontSize: 13, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{t.text}</span>
              <button className="ghost icon-btn" style={{ color: "var(--danger)" }} onClick={() => del(t)}>🗑</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
