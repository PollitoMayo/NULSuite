import { ChangeEvent, ClipboardEvent, KeyboardEvent, useRef, useState } from "react";
import { emojify, search as emojiSearch } from "node-emoji";

interface Props {
  value:        string;
  onChange:     (v: string) => void;
  placeholder?: string;
}

interface Suggestion { emoji: string; name: string }

const MAX_SUGGESTIONS = 8;

/**
 * Text input that autocompletes Discord-style emoji shortnames.
 * As the user types `:star` a floating list appears; picking an entry
 * replaces the `:query` fragment in-place with the Unicode emoji.
 */
export default function EmojiInput({ value, onChange, placeholder }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [highlight,   setHighlight]   = useState(0);
  const [queryStart,  setQueryStart]  = useState<number | null>(null);

  function recomputeSuggestions(text: string, caret: number) {
    const before = text.slice(0, caret);
    const colon  = before.lastIndexOf(":");
    if (colon === -1) { setSuggestions([]); setQueryStart(null); return; }
    const query = before.slice(colon + 1);
    if (!query || /[\s:]/.test(query)) { setSuggestions([]); setQueryStart(null); return; }
    const matches = emojiSearch(query).slice(0, MAX_SUGGESTIONS);
    setSuggestions(matches);
    setQueryStart(matches.length ? colon : null);
    setHighlight(0);
  }

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const text  = e.target.value;
    const caret = e.target.selectionStart ?? text.length;
    onChange(text);
    recomputeSuggestions(text, caret);
  }

  function pick(s: Suggestion) {
    if (queryStart == null || !inputRef.current) return;
    const caret  = inputRef.current.selectionStart ?? value.length;
    const before = value.slice(0, queryStart);
    const after  = value.slice(caret);
    const next   = before + s.emoji + after;
    onChange(next);
    setSuggestions([]);
    setQueryStart(null);
    const newCaret = before.length + s.emoji.length;
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(newCaret, newCaret);
    });
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!suggestions.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHighlight((h) => (h + 1) % suggestions.length); }
    else if (e.key === "ArrowUp")   { e.preventDefault(); setHighlight((h) => (h - 1 + suggestions.length) % suggestions.length); }
    else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(suggestions[highlight]); }
    else if (e.key === "Escape") { setSuggestions([]); setQueryStart(null); }
  }

  function handlePaste(e: ClipboardEvent<HTMLInputElement>) {
    const raw = e.clipboardData.getData("text");
    if (!raw.includes(":")) return;
    const converted = emojify(raw);
    if (converted === raw) return;
    e.preventDefault();
    const input = e.currentTarget;
    const start = input.selectionStart ?? value.length;
    const end   = input.selectionEnd   ?? start;
    const next  = value.slice(0, start) + converted + value.slice(end);
    onChange(next);
    const newCaret = start + converted.length;
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(newCaret, newCaret);
    });
  }

  return (
    <div style={{ position: "relative" }}>
      <input
        ref={inputRef}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onBlur={() => setTimeout(() => { setSuggestions([]); setQueryStart(null); }, 120)}
        placeholder={placeholder}
      />
      {suggestions.length > 0 && (
        <div style={s.dropdown}>
          {suggestions.map((sg, i) => (
            <div
              key={`${sg.name}-${i}`}
              onMouseDown={(e) => { e.preventDefault(); pick(sg); }}
              style={{ ...s.row, background: i === highlight ? "var(--border)" : "transparent" }}
            >
              <span style={s.emoji}>{sg.emoji}</span>
              <span style={s.name}>:{sg.name}:</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  dropdown: {
    position: "absolute", top: "100%", left: 0, minWidth: 220, maxHeight: 260,
    overflowY: "auto", zIndex: 20, background: "var(--surface)",
    border: "1px solid var(--border)", borderRadius: 6, marginTop: 4,
    boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
  },
  row:   { padding: "6px 10px", display: "flex", gap: 10, alignItems: "center", cursor: "pointer" },
  emoji: { fontSize: 18 },
  name:  { fontSize: 12, color: "var(--text-muted)" },
};
