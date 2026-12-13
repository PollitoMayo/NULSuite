import { FormEvent, useState } from "react";
import type { ItemDto } from "@nul/shared";
import EmojiInput from "./EmojiInput.js";
import DiscordMarkdown from "./DiscordMarkdown.js";

interface Props {
  initial?: ItemDto;
  saving:   boolean;
  error:    string | null;
  onSubmit: (values: {
    name:        string;
    description: string;
    emoji:       string;
    price:       number;
  }) => void;
  onClose: () => void;
}

export default function ItemForm({ initial, saving, error, onSubmit, onClose }: Props) {
  const [name,        setName]        = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [emoji,       setEmoji]       = useState(initial?.emoji ?? "");
  const [price,       setPrice]       = useState(initial?.price ?? 0);

  function submit(e: FormEvent) {
    e.preventDefault();
    onSubmit({
      name:        name.trim(),
      description: description,
      emoji:       emoji.trim(),
      price:       Number(price) || 0,
    });
  }

  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "120px 1fr", gap: 10 }}>
        <div>
          <label>Emoji</label>
          <EmojiInput value={emoji} onChange={setEmoji} placeholder=":star:" />
          <p style={s.hint}>Escribe <code>:</code> para abrir el selector.</p>
        </div>
        <div>
          <label>Nombre</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </div>
      </div>

      <div>
        <label>Descripción</label>
        <textarea
          rows={5}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Admite markdown: **negrita**, *cursiva*, `código`, ||spoiler||, :emoji:…"
          style={{ fontFamily: "ui-monospace, monospace", fontSize: 13 }}
        />
        <p style={s.hint}>
          Markdown de Discord: <code>**negrita**</code> · <code>*cursiva*</code> · <code>__subrayado__</code> ·
          {" "}<code>~~tachado~~</code> · <code>`código`</code> · <code>||spoiler||</code> · <code>:emoji:</code>
        </p>
        {description.trim() && (
          <div style={s.preview}>
            <p style={s.previewLabel}>Vista previa</p>
            <DiscordMarkdown source={description} />
          </div>
        )}
      </div>

      <div>
        <label>Precio</label>
        <div style={s.coinInputWrap}>
          <span style={s.coinPrefix}>🪙</span>
          <input
            type="number"
            min={0}
            value={price}
            onChange={(e) => setPrice(Number(e.target.value))}
            style={s.coinInput}
          />
        </div>
      </div>

      {error && <p style={{ color: "var(--danger)", fontSize: 13 }}>{error}</p>}

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
        <button type="button" className="ghost" onClick={onClose}>Cancelar</button>
        <button type="submit" disabled={saving}>{saving ? "Guardando…" : initial ? "Guardar" : "Crear"}</button>
      </div>
    </form>
  );
}

const s: Record<string, React.CSSProperties> = {
  hint:         { fontSize: 11, color: "var(--text-muted)", marginTop: 5 },
  preview:      { marginTop: 8, padding: 10, background: "var(--background)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 13 },
  previewLabel: { fontSize: 10, letterSpacing: 0.5, color: "var(--text-muted)", textTransform: "uppercase", marginBottom: 4 },
  coinInputWrap:{ display: "flex", alignItems: "stretch" },
  coinPrefix:   { background: "var(--border)", padding: "9px 10px", borderRadius: "6px 0 0 6px", border: "1px solid var(--border)", borderRight: "none", fontSize: 14 },
  coinInput:    { borderRadius: "0 6px 6px 0", borderLeft: "none", flex: 1, minWidth: 0 },
};
