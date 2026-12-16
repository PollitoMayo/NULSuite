import {
  ChangeEvent,
  ClipboardEvent,
  KeyboardEvent,
  TextareaHTMLAttributes,
  useRef,
  useState,
} from "react";
import { emojify, search as emojiSearch } from "node-emoji";

type NativeProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "onChange"
>;

interface Props extends NativeProps {
  value:    string;
  onChange: (v: string) => void;
}

interface Suggestion { emoji: string; name: string }

const MAX_SUGGESTIONS = 8;

/**
 * Multi-line counterpart of EmojiInput. Autocompletes `:shortname:` while
 * typing and converts pasted text containing shortcodes into real unicode
 * so emojis copied from Discord stop showing as `:sparkles:`.
 */
export default function EmojiTextarea({ value, onChange, onKeyDown, onPaste, ...rest }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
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

  function handleChange(e: ChangeEvent<HTMLTextAreaElement>) {
    const text  = e.target.value;
    const caret = e.target.selectionStart ?? text.length;
    onChange(text);
    recomputeSuggestions(text, caret);
  }

  function pick(s: Suggestion) {
    const ta = ref.current;
    if (queryStart == null || !ta) return;
    const caret  = ta.selectionStart ?? value.length;
    const before = value.slice(0, queryStart);
    const after  = value.slice(caret);
    const next   = before + s.emoji + after;
    onChange(next);
    setSuggestions([]);
    setQueryStart(null);
    const newCaret = before.length + s.emoji.length;
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(newCaret, newCaret);
    });
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (suggestions.length) {
      if (e.key === "ArrowDown") { e.preventDefault(); setHighlight((h) => (h + 1) % suggestions.length); return; }
      if (e.key === "ArrowUp")   { e.preventDefault(); setHighlight((h) => (h - 1 + suggestions.length) % suggestions.length); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(suggestions[highlight]); return; }
      if (e.key === "Escape")    { setSuggestions([]); setQueryStart(null); return; }
    }
    onKeyDown?.(e);
  }

  function handlePaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    onPaste?.(e);
    if (e.defaultPrevented) return;
    const raw = e.clipboardData.getData("text");
    if (!raw.includes(":")) return;
    const converted = emojify(raw);
    if (converted === raw) return;
    e.preventDefault();
    const ta = e.currentTarget;
    const start = ta.selectionStart ?? value.length;
    const end   = ta.selectionEnd   ?? start;
    const next  = value.slice(0, start) + converted + value.slice(end);
    onChange(next);
    const newCaret = start + converted.length;
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(newCaret, newCaret);
    });
  }

  const { style: styleProp, ...restProps } = rest;
  return (
    <div style={{ position: "relative", flex: styleProp?.flex, minWidth: 0 }}>
      <textarea
        {...restProps}
        ref={ref}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onBlur={(e) => { setTimeout(() => { setSuggestions([]); setQueryStart(null); }, 120); rest.onBlur?.(e); }}
        style={{ width: "100%", boxSizing: "border-box", ...styleProp }}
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
