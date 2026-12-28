/**
 * Ficha de cada comando: alimenta el menú lateral y el encabezado
 * de cada página. Las descripciones y opciones salen de `packages/bot`, así
 * que si cambian en el bot cambian aquí al volver a compilar.
 */
import { T } from "../../../bot/src/texts";

export type CommandOption = {
  name:        string;
  description: string;
  required?:   boolean;
  limits?:     string;
};

export type CommandInfo = {
  slug:        string;
  /** Cómo se escribe o se llama en Discord. */
  title:       string;
  emoji:       string;
  description: string;
  /** Quién ve lo que responde el bot. */
  seenBy:      string;
  who:         string;
  options?:    CommandOption[];
};

export type CommandGroup = { name: string; commands: CommandInfo[] };

const E = T.economy;

/** Categorías del menú lateral. */
export const groups: CommandGroup[] = [
  {
    name: "B.E.L.L.",
    commands: [
      // Literal en commands/info.ts: no pasa por texts.ts.
      { slug: "info", title: "/info", emoji: "🌙", description: "Habla con B.E.L.L.", seenBy: "Solo tú", who: "Todos" },
    ],
  },
  {
    name: "Economía",
    commands: [
      { slug: "chambear", title: "/chambear", emoji: "💼", description: E.chambear.description, seenBy: "Todo el canal", who: "Todos" },
      { slug: "crimen", title: "/crimen", emoji: "🦹", description: E.crimen.description, seenBy: "Todo el canal", who: "Todos" },
      { slug: "billetera", title: "/billetera", emoji: "🪙", description: E.billetera.description, seenBy: "Todo el canal", who: "Todos" },
      { slug: "ranking", title: "/ranking", emoji: "🏆", description: E.ranking.description, seenBy: "Todo el canal", who: "Todos" },
      { slug: "tienda", title: "/tienda", emoji: "🛒", description: E.tienda.description, seenBy: "La tienda, solo tú. La compra, todo el canal", who: "Todos" },
      {
        slug: "comprar", title: "/comprar", emoji: "🛍️", description: E.comprar.description, seenBy: "Todo el canal", who: "Todos",
        options: [
          { name: "item", description: E.comprar.optionItemDesc, required: true, limits: "Se elige de la lista" },
          { name: "cantidad", description: E.comprar.optionQuantityDesc, limits: "De 1 a 100" },
        ],
      },
      { slug: "inventario", title: "/inventario", emoji: "🎒", description: E.inventario.description, seenBy: "El inventario, solo tú. El uso, todo el canal", who: "Todos" },
      {
        slug: "usar", title: "/usar", emoji: "✨", description: E.usar.description, seenBy: "Todo el canal", who: "Todos",
        options: [
          { name: "item", description: E.usar.optionItemDesc, required: true, limits: "Se elige de tu inventario" },
        ],
      },
    ],
  },
  {
    // Funcionan sin comando: el bot los detecta o los publica solo.
    name: "Eventos",
    commands: [
      { slug: "dados", title: "Tirar dados", emoji: "🎲", description: "Tira dados o calcula escribiendo en el chat, sin comando", seenBy: "Todo el canal", who: "Todos" },
      { slug: "despedida", title: "Despedida", emoji: "🪦", description: "Avisa cuando alguien se va del servidor", seenBy: "Los canales elegidos", who: "Automático" },
      { slug: "expulsion", title: "Expulsión", emoji: "🚪", description: "Avisa cuando alguien es expulsado del servidor", seenBy: "Los canales elegidos", who: "Automático" },
      { slug: "baneo", title: "Baneo", emoji: "🔨", description: "Avisa cuando alguien es baneado del servidor", seenBy: "Los canales elegidos", who: "Automático" },
    ],
  },
  {
    name: "Moderación",
    commands: [
      {
        slug: "recompensa", title: "/recompensa", emoji: "🎁", description: E.recompensa.description, seenBy: "Todo el canal", who: "Solo moderadores",
        options: [
          { name: "usuario", description: E.recompensa.optionUserDesc, required: true },
          { name: "dinero", description: E.recompensa.optionMoneyDesc, limits: "Desde 1" },
          { name: "item", description: E.recompensa.optionItemDesc, limits: "Se elige de la lista" },
          { name: "cantidad", description: E.recompensa.optionQuantityDesc, limits: "De 1 a 100" },
        ],
      },
    ],
  },
];

/** Tienen página, pero no aparecen en el menú lateral. */
const unlisted: CommandInfo[] = [
  { slug: "batalla", title: "/batalla", emoji: "⚔️", description: T.commands.batalla.description, seenBy: "Todo el canal", who: "Todos" },
  { slug: "finalizar-batalla", title: T.commands.battleEnd.name, emoji: "🛑", description: "Cierra una batalla en curso desde el menú del mensaje", seenBy: "Todo el canal", who: "Todos" },
];

export const commands: CommandInfo[] = [...groups.flatMap((g) => g.commands), ...unlisted];
