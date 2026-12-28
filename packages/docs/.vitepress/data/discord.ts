/** Modelo de lo que se dibuja en una vista previa, y formato de texto de Discord. */

export type Button = {
  label?:    string;
  emoji?:    string;
  style?:    "primary" | "secondary" | "success" | "danger";
  disabled?: boolean;
  /** Escena a la que salta la vista previa al hacer clic. */
  to?:       string;
};

export type Select = { placeholder: string; options?: string[]; to?: string };

export type Block =
  | { type: "text"; text: string }
  | { type: "separator" }
  | { type: "section"; text: string; button: Button }
  | { type: "buttons"; buttons: Button[] };

export type Embed = {
  color:        string;
  author?:      string;
  title?:       string;
  description?: string;
  fields?:      { name: string; value: string; inline?: boolean }[];
  footer?:      string;
};

export type Message = {
  /** Sin `user`, el mensaje es del bot. */
  user?:      string;
  /** "Luna ha utilizado /tienda" encima de la respuesta. */
  command?:   { user: string; name: string };
  replyTo?:   { user: string; text: string };
  /** "Solo tú puedes ver esto". */
  ephemeral?: boolean;
  content?:   string;
  container?: { color: string; blocks: Block[] };
  embed?:     Embed;
  buttons?:   Button[];
  select?:    Select;
  menu?:      { items: string[]; active: string; to?: string };
};

export type Scene = {
  id:        string;
  label:     string;
  /** Una frase bajo la vista previa que explica lo que se ve. */
  caption:   string;
  channel?:  string;
  messages?: Message[];
  composer?: {
    command:      string;
    options?:     { name: string; value?: string }[];
    suggestions?: { label: string; to?: string }[];
  };
  modal?: { title: string; fields: { label: string; placeholder: string; value?: string }[]; to?: string };
};

export function hex(color: number): string {
  return `#${color.toString(16).padStart(6, "0")}`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function inline(s: string): string {
  return s
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    // En las vistas previas `<t:N:R>` lleva minutos, no un timestamp real.
    .replace(/&lt;t:(\d+):R&gt;/g, '<span class="dc-time">en $1 minutos</span>')
    .replace(/&lt;@([^&]+)&gt;/g, '<span class="dc-mention">@$1</span>')
    // En las vistas previas `<#…>` lleva el nombre del canal, no su ID.
    .replace(/&lt;#([^&]+)&gt;/g, '<span class="dc-mention">#$1</span>')
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/(^|\s)_(.+?)_(?=\s|$)/g, "$1<em>$2</em>");
}

/** Subconjunto del markdown de Discord que usan los mensajes del bot. */
export function renderMarkdown(text: string): string {
  return escapeHtml(text)
    .split(/```\n?([\s\S]*?)\n?```\n?/)
    .map((chunk, i) => {
      if (i % 2 === 1) return `<pre>${chunk}</pre>`;
      if (!chunk) return "";
      return chunk.replace(/\n$/, "").split("\n").map((line) => {
        if (line.startsWith("# ")) return `<div class="dc-h1">${inline(line.slice(2))}</div>`;
        if (line.startsWith("### ")) return `<div class="dc-h3">${inline(line.slice(4))}</div>`;
        if (line.startsWith("-# ")) return `<div class="dc-sub">${inline(line.slice(3))}</div>`;
        if (line.startsWith("&gt; ")) return `<div class="dc-quote">${inline(line.slice(5))}</div>`;
        return `<div>${inline(line) || "&nbsp;"}</div>`;
      }).join("");
    })
    .join("");
}
