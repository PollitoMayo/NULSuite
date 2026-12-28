import { emojify } from "node-emoji";
import { Fragment, ReactNode } from "react";

/**
 * Minimal Discord-flavored markdown renderer. Supports the inline formatting
 * most commonly used in embeds: **bold**, *italic*, _italic_, __underline__,
 * ~~strike~~, `code`, ||spoiler||, [text](url), and `:emoji:` shortnames.
 * Fenced ```code``` blocks and `> ` blockquotes are also parsed.
 */
export default function DiscordMarkdown({ source }: { source: string }) {
  if (!source.trim()) return <span style={{ color: "var(--text-muted)" }}>Sin descripción</span>;

  // First emojify `:name:` → unicode so the inline parser just sees plain text.
  const withEmojis = emojify(source);

  return <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{renderBlocks(withEmojis)}</div>;
}

function renderBlocks(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const parts = text.split(/(```[\s\S]*?```)/g);
  parts.forEach((part, i) => {
    if (part.startsWith("```") && part.endsWith("```")) {
      const code = part.slice(3, -3).replace(/^\w*\n/, "").replace(/^\n/, "");
      nodes.push(<pre key={`cb-${i}`} style={s.codeBlock}>{code}</pre>);
    } else {
      part.split("\n").forEach((line, j) => {
        if (j > 0) nodes.push(<br key={`br-${i}-${j}`} />);
        if (line.startsWith("> ")) {
          nodes.push(<span key={`q-${i}-${j}`} style={s.quote}>{renderInline(line.slice(2))}</span>);
        } else {
          nodes.push(<Fragment key={`l-${i}-${j}`}>{renderInline(line)}</Fragment>);
        }
      });
    }
  });
  return nodes;
}

type Rule = { regex: RegExp; render: (groups: RegExpMatchArray, key: string) => ReactNode };

const RULES: Rule[] = [
  { regex: /\*\*([^\n*]+?)\*\*/,            render: (m, k) => <strong key={k}>{renderInline(m[1])}</strong> },
  { regex: /__([^\n_]+?)__/,                render: (m, k) => <u key={k}>{renderInline(m[1])}</u> },
  { regex: /~~([^\n~]+?)~~/,                render: (m, k) => <s key={k}>{renderInline(m[1])}</s> },
  { regex: /\*([^\n*]+?)\*/,                render: (m, k) => <em key={k}>{renderInline(m[1])}</em> },
  { regex: /_([^\n_]+?)_/,                  render: (m, k) => <em key={k}>{renderInline(m[1])}</em> },
  { regex: /`([^`\n]+?)`/,                  render: (m, k) => <code key={k} style={s.code}>{m[1]}</code> },
  { regex: /\|\|([^\n]+?)\|\|/,             render: (m, k) => <span key={k} style={s.spoiler}>{renderInline(m[1])}</span> },
  { regex: /\[([^\]\n]+)\]\(([^)\n]+)\)/,   render: (m, k) => <a key={k} href={m[2]} style={s.link} target="_blank" rel="noreferrer">{m[1]}</a> },
];

function renderInline(text: string, depth = 0): ReactNode[] {
  if (!text) return [];
  if (depth > 6) return [text];

  for (const rule of RULES) {
    const match = text.match(rule.regex);
    if (!match || match.index === undefined) continue;
    const before = text.slice(0, match.index);
    const after  = text.slice(match.index + match[0].length);
    const key    = `m-${depth}-${match.index}`;
    return [...renderInline(before, depth + 1), rule.render(match, key), ...renderInline(after, depth + 1)];
  }
  return [text];
}

const s: Record<string, React.CSSProperties> = {
  codeBlock: { background: "var(--code-bg)", border: "1px solid var(--border)", padding: "8px 10px", borderRadius: 4, fontSize: 12, fontFamily: "ui-monospace, monospace", overflowX: "auto" },
  code:      { background: "var(--code-bg)", padding: "1px 5px", borderRadius: 3, fontSize: 12, fontFamily: "ui-monospace, monospace" },
  quote:     { display: "inline-block", borderLeft: "3px solid var(--border)", paddingLeft: 8, color: "var(--text-muted)" },
  spoiler:   { background: "var(--spoiler-bg)", color: "var(--spoiler-bg)", borderRadius: 3, padding: "0 2px" },
  link:      { color: "var(--link)", textDecoration: "none" },
};
