/**
 * Escenas de cada vista previa. Los textos del bot y los colores se importan
 * de `packages/bot`; aquí solo se inventan los datos de ejemplo.
 */
import { T } from "../../../bot/src/texts";
import { COLOR_ERROR, COLOR_PRIMARY, COLOR_SECONDARY } from "../../../bot/src/theme";
import {
  ACTIVE_MARKER, EMBED_TITLE, EMPTY_HINT, INIT_FIELD, ROUND_FIELD,
  participantsFieldName, sidesDescription,
} from "../../../bot/src/battle/constants";
import { DEFAULT_INFO_TEXTS } from "../../../shared/src/db/info-defaults";
import { hex, type Block, type Button, type Embed, type Message, type Scene } from "./discord";

const PRIMARY   = hex(COLOR_PRIMARY);
const SECONDARY = hex(COLOR_SECONDARY);
const ERROR     = hex(COLOR_ERROR);
const BATTLE    = "#ed4245";

const E = T.economy;
const B = T.battle;

const YOU   = "Luna";
const OTHER = "Kai";

const POTION = { emoji: "🧪", name: "Poción",      price: 150, description: "Recupera un poco de energía" };
const KEY    = { emoji: "🗝️", name: "Llave vieja", price: 400, description: "Nadie recuerda qué puerta abre" };
const CHARM  = { emoji: "🌙", name: "Amuleto",     price: 900, description: "" };

const text = (t: string): Block => ({ type: "text", text: t });
const line: Block = { type: "separator" };

/** Respuesta a un comando con la barra de color lateral. */
function reply(name: string, color: string, blocks: Block[], extra: Partial<Message> = {}): Message {
  return { command: { user: YOU, name }, container: { color, blocks }, ...extra };
}

function nav(label: string, next?: string, prev?: string): Button[] {
  return [
    { emoji: "⏮️", disabled: !prev, to: prev },
    { emoji: "◀️", disabled: !prev, to: prev },
    { label, disabled: true },
    { emoji: "▶️", disabled: !next, to: next },
    { emoji: "⏭️", disabled: !next, to: next },
  ];
}

const remind = (to: string): Block => ({
  type: "buttons",
  buttons: [{ emoji: "⏰", label: E.reminders.buttonLabel, to }],
});

// ---------------- Tienda e inventario ----------------

const shopItem = (it: typeof POTION, to: string): Block => ({
  type: "section",
  text: E.tienda.itemLine(it.emoji, it.name, it.description),
  button: { emoji: "🪙", label: E.tienda.priceLabel(it.price), style: "success", to },
});

const shop = (items: Block[], buttons: Button[]): Message =>
  reply("tienda", PRIMARY, [text(E.tienda.header), line, ...items, line, { type: "buttons", buttons }], { ephemeral: true });

const bag = (quantity: number, to: string): Message =>
  reply("inventario", PRIMARY, [
    text(E.inventario.header(YOU)),
    line,
    {
      type: "section",
      text: E.inventario.itemLine(KEY.emoji, KEY.name, 1, KEY.description),
      button: { label: E.inventario.useButton, style: "primary" },
    },
    {
      type: "section",
      text: E.inventario.itemLine(POTION.emoji, POTION.name, quantity, POTION.description),
      button: { label: E.inventario.useButton, style: "primary", to },
    },
    line,
    { type: "buttons", buttons: nav(E.inventario.pageFooter(1, 1)) },
  ], { ephemeral: true });

const bought = (n: number) => [
  text(E.tienda.receiptTitle), line,
  text(`${E.tienda.receiptLine(POTION.emoji, POTION.name, n)}\n${E.tienda.receiptTotal(POTION.price * n)}`), line,
  text(E.tienda.receiptThanks),
];
const usedReceipt = (it: typeof POTION, left: number) => [
  text(E.usar.receiptTitle), line,
  text(E.usar.used(it.emoji, it.name, 1)), line,
  text(E.usar.remaining(it.name, left)),
];
const used = (n: number) => usedReceipt(POTION, n);

// ---------------- Ranking ----------------

const board: [string, number][] = [
  [OTHER, 3400], [YOU, 1250], ["Nova", 980], ["Milo", 875], ["Iris", 640], ["Bruno", 510],
  ["Vera", 430], ["Teo", 300], ["Sol", 220], ["Ren", 150], ["Alma", 90], ["Leo", 40],
];
const rankingPage = (page: number, footer: string | null = E.ranking.topMessage(2), extra: Partial<Message> = {}): Message =>
  reply("ranking", PRIMARY, [
    text(E.ranking.header),
    line,
    text(board
      .map(([name, money], i) => E.ranking.line(i + 1, name, money, name === (extra.command?.user ?? YOU)))
      .slice((page - 1) * 10, page * 10)
      .join("\n")),
    { type: "buttons", buttons: nav(`${page} / 2`, page === 1 ? "pagina-2" : undefined, page === 2 ? "pagina-1" : undefined) },
    ...(footer === null ? [] : [line, text(footer)]),
  ], extra);

// ---------------- Batalla ----------------

const RED = "Rojos", BLUE = "Azules";
const ROCKY = "Rocky", MONTY = "Monty", MOVE = "Placaje";
const fighter = (user: string, name: string, hp: number, max: number) =>
  `[<@${user}>] **${name}**(${hp}/${max}) [#${name.toLowerCase()}]`;

function battleEmbed(round: number, a: string, b: string, initiative?: string): Embed {
  return {
    color:       BATTLE,
    title:       EMBED_TITLE,
    description: sidesDescription(RED, BLUE),
    fields: [
      { name: ROUND_FIELD, value: String(round) },
      ...(initiative ? [{ name: INIT_FIELD, value: initiative }] : []),
      { name: participantsFieldName(RED),  value: a },
      { name: participantsFieldName(BLUE), value: b },
    ],
  };
}

const joinButtons = (to: string): Button[] => [
  { label: RED,  style: "primary", to },
  { label: BLUE, style: "secondary" },
  { label: B.setup.startButtonLabel, style: "success", to: "comenzar" },
];

const initiative = (active: string) =>
  [[YOU, ROCKY, 19], [OTHER, MONTY, 12]]
    .map(([u, n, v], i) => `${i + 1}. ${n === active ? `${ACTIVE_MARKER} ` : ""}[<@${u}>] **${n}** — ${v}`)
    .join("\n");

const attackDetail = [
  "```\nHP 60/60 | ATK 3 | DEF 4 | SP.ATK 1 | SP.DEF 2 | SPD 2\n```",
  B.attack.moveUsedAgainst(ROCKY, MOVE, MONTY),
  B.attack.hitLine(16, " (1d20 [14] + 2)", B.attack.hitLabels.hit),
  B.attack.damageInflict(13, "1d10[6] + ATK +3 + STAB +4", ""),
  B.attack.damageTaken(MONTY, 9, 13, "DEF", 4),
].join("\n");

const turnButtons: Button[] = [
  { label: B.attack.attackButtonLabel, style: "primary", to: "movimiento" },
  { label: B.attack.escapeButtonLabel, style: "danger" },
];

/** Confirmación efímera del botón Recuérdamelo + el DM que llega después. */
const reminderScene = (cmd: "chambear" | "crimen"): Scene => ({
  id: "recordatorio", label: "Recordatorio",
  caption: "El bot confirma y te escribe por mensaje directo cuando puedas volver. Si el comando tiene canales asignados, el mensaje los nombra. Pulsa las pestañas de mañana, tarde y noche para ver cómo cambia el saludo.",
  messages: [
    { container: { color: PRIMARY, blocks: [text(E.reminders.registeredTitle), line, text(E[cmd].reminderPromise(42))] }, ephemeral: true },
    { container: { color: PRIMARY, blocks: [text(E.reminders.dm(cmd, 21, ["economía"]))] } },
  ],
});

/** Solo el DM de recordatorio, a una hora de Chile concreta. */
const reminderDmScene = (cmd: "chambear" | "crimen", id: string, label: string, hour: number, caption: string): Scene => ({
  id, label, caption,
  messages: [{ container: { color: PRIMARY, blocks: [text(E.reminders.dm(cmd, hour))] } }],
});

const reminderDmScenes = (cmd: "chambear" | "crimen"): Scene[] => [
  reminderDmScene(cmd, "dm-manana", "DM de mañana", 9,  "Si el aviso llega entre las 06:00 y las 11:59 (hora de Chile)."),
  reminderDmScene(cmd, "dm-tarde",  "DM de tarde",  16, "Si el aviso llega entre las 12:00 y las 19:59 (hora de Chile)."),
  reminderDmScene(cmd, "dm-noche",  "DM de noche",  23, "Si el aviso llega entre las 20:00 y las 05:59 (hora de Chile)."),
];

/** Aviso de B.E.L.L. cuando el saldo supera el límite de /chambear y /crimen. */
const tooRichScene = (cmd: "chambear" | "crimen"): Scene => ({
  id: "demasiado-dinero", label: "Demasiado dinero",
  caption: "Con más de 🪙 10.000 en tu cuenta, este comando deja de estar disponible. Solo tú ves el aviso.",
  messages: [reply(cmd, SECONDARY, [
    text(E.common.tooRichTitle), line, text(E.common.tooRich(12480)),
  ], { ephemeral: true })],
});

export const previews: Record<string, Scene[]> = {
  chambear: [
    {
      id: "gana", label: "Ganas",
      caption: "Pulsa Recuérdamelo para ver qué pasa.",
      messages: [reply("chambear", PRIMARY, [
        text(`${YOU} trabajó duro y ganó **120** monedas.`), line, remind("recordatorio"),
      ])],
    },
    {
      id: "espera", label: "Muy pronto",
      caption: "Si todavía no pasa el tiempo de espera, el aviso solo lo ves tú.",
      messages: [reply("chambear", SECONDARY, [
        text(E.chambear.cooldown(42)), line, remind("recordatorio"),
      ], { ephemeral: true })],
    },
    reminderScene("chambear"),
    ...reminderDmScenes("chambear"),
    tooRichScene("chambear"),
  ],

  crimen: [
    {
      id: "exito", label: "Sale bien",
      caption: "Con suerte, te llevas el botín.",
      messages: [reply("crimen", PRIMARY, [
        text(`${YOU} escapó con **340** monedas sin dejar rastro.`), line, remind("espera"),
      ])],
    },
    {
      id: "multa", label: "Sale mal",
      caption: "La barra roja indica que perdiste monedas.",
      messages: [reply("crimen", ERROR, [
        text(`A ${YOU} lo pillaron y tuvo que pagar **150** monedas de multa.`), line, remind("espera"),
      ])],
    },
    {
      id: "espera", label: "Muy pronto",
      caption: "Si todavía no pasa el tiempo de espera, el aviso solo lo ves tú.",
      messages: [reply("crimen", SECONDARY, [
        text(E.crimen.cooldown(42)), line, remind("recordatorio"),
      ], { ephemeral: true })],
    },
    reminderScene("crimen"),
    ...reminderDmScenes("crimen"),
    tooRichScene("crimen"),
  ],

  billetera: [
    {
      id: "billetera", label: "Tu billetera",
      caption: "Tu saldo, tu última transacción y tu lugar en el ranking.",
      messages: [reply("billetera", PRIMARY, [
        text(E.billetera.header), line,
        text(`${E.billetera.balance(1250)}\n${E.billetera.lastTx(new Date("2026-12-28T00:14:00Z"))}`), line,
        text(E.billetera.rank(2)),
      ])],
    },
  ],

  ranking: [
    { id: "pagina-1", label: "Página 1", caption: "Pulsa ▶️ para ver la página siguiente.", messages: [rankingPage(1)] },
    { id: "pagina-2", label: "Página 2", caption: "Pulsa ◀️ para volver.", messages: [rankingPage(2)] },
    {
      id: "fuera", label: "Fuera del top 10",
      caption: "Desde el puesto 11, el mensaje termina en los botones.",
      messages: [rankingPage(1, null, { command: { user: "Alma", name: "ranking" } })],
    },
  ],

  tienda: [
    {
      id: "pagina-1", label: "Tienda",
      caption: "Pulsa un precio para comprar, o ▶️ para ver más items.",
      messages: [shop([shopItem(KEY, "sin-dinero"), shopItem(POTION, "compra")], nav(E.tienda.pageFooter(1, 2), "pagina-2"))],
    },
    {
      id: "pagina-2", label: "Página 2",
      caption: "Aquí se ven solo algunos items. En Discord entran 6 por página.",
      messages: [shop([shopItem(CHARM, "sin-dinero")], nav(E.tienda.pageFooter(2, 2), undefined, "pagina-1"))],
    },
    {
      id: "compra", label: "Compra",
      caption: "La tienda solo la ves tú, pero la compra se anuncia en el canal.",
      messages: [{ container: { color: PRIMARY, blocks: bought(1) } }],
    },
    {
      id: "sin-dinero", label: "Sin dinero",
      caption: "Si no te alcanza, no se compra nada y solo tú ves el aviso.",
      messages: [{ container: { color: ERROR, blocks: [text(E.tienda.insufficientTitle), line, text(E.tienda.insufficient(400, 250))] }, ephemeral: true }],
    },
  ],

  comprar: [
    {
      id: "escribir", label: "Escribir",
      caption: "Elige un item de la lista para comprarlo.",
      composer: {
        command: "comprar",
        options: [{ name: "item" }, { name: "cantidad", value: "3" }],
        suggestions: [
          { label: `${KEY.emoji} ${KEY.name} — ${KEY.price} 🪙`, to: "sin-dinero" },
          { label: `${POTION.emoji} ${POTION.name} — ${POTION.price} 🪙`, to: "compra" },
        ],
      },
    },
    {
      id: "compra", label: "Compra",
      caption: "Todo el canal ve lo que compraste.",
      messages: [reply("comprar", PRIMARY, bought(3))],
    },
    {
      id: "sin-dinero", label: "Sin dinero",
      caption: "El precio es el total: 3 llaves de 400.",
      messages: [reply("comprar", ERROR, [text(E.tienda.insufficientTitle), line, text(E.tienda.insufficient(1200, 850))], { ephemeral: true })],
    },
  ],

  inventario: [
    {
      id: "inventario", label: "Inventario",
      caption: "Pulsa Usar junto a la poción.",
      messages: [bag(3, "usado")],
    },
    {
      id: "usado", label: "Usar un item",
      caption: "El inventario solo lo ves tú, pero usar un item se anuncia en el canal.",
      messages: [{ container: { color: PRIMARY, blocks: used(2) } }],
    },
    {
      id: "vacio", label: "Vacío",
      caption: "Lo que ves si todavía no tienes nada.",
      messages: [reply("inventario", ERROR, [text(E.inventario.empty)], { ephemeral: true })],
    },
  ],

  usar: [
    {
      id: "escribir", label: "Escribir",
      caption: "La lista solo muestra items que tienes. Elige uno.",
      composer: {
        command: "usar",
        options: [{ name: "item" }],
        suggestions: [
          { label: `${KEY.emoji} ${KEY.name}`, to: "ultimo" },
          { label: `${POTION.emoji} ${POTION.name}`, to: "usado" },
        ],
      },
    },
    {
      id: "usado", label: "Usado",
      caption: "El bot dice cuántos te quedan.",
      messages: [reply("usar", PRIMARY, used(2))],
    },
    {
      id: "ultimo", label: "El último",
      caption: "Cuando gastas la última unidad.",
      messages: [reply("usar", PRIMARY, usedReceipt(KEY, 0))],
    },
  ],

  recompensa: [
    {
      id: "escribir", label: "Escribir",
      caption: "Indica dinero, item o ambos.",
      composer: {
        command: "recompensa",
        options: [
          { name: "usuario", value: `@${YOU}` }, { name: "dinero", value: "500" },
          { name: "item", value: `${POTION.emoji} ${POTION.name}` }, { name: "cantidad", value: "2" },
        ],
      },
    },
    {
      id: "entregada", label: "Entregada",
      caption: "Todo el canal ve quién recibió qué y quién lo entregó.",
      messages: [{
        command: { user: OTHER, name: "recompensa" },
        container: { color: PRIMARY, blocks: [text([
          `### ${E.recompensa.title(`<@${YOU}>`)}`,
          E.recompensa.moneyLine(500),
          E.recompensa.itemLine(POTION.emoji, POTION.name, 2),
          `-# ${E.recompensa.footer(OTHER)}`,
        ].join("\n"))] },
      }],
    },
    {
      id: "sin-permiso", label: "Sin permiso",
      caption: "Lo que ve alguien que no está autorizado.",
      messages: [reply("recompensa", ERROR, [text(E.recompensa.noPermission)], { ephemeral: true })],
    },
  ],

  info: DEFAULT_INFO_TEXTS.map((t, i) => ({
    id: `frase-${i + 1}`, label: `Frase ${i + 1}`,
    caption: "Una de las frases que trae el bot. Cada vez sale una al azar.",
    messages: [reply("info", PRIMARY, [text(t)], { ephemeral: true })],
  })),

  "canal-asignado": [
    {
      id: "denegado", label: "Canal equivocado",
      caption: "Si el comando tiene canales asignados y lo usas en otro, el bot lo rechaza y nombra los canales permitidos. Solo tú ves el aviso.",
      channel: "general",
      messages: [reply("chambear", ERROR, [
        text(T.commands.wrongChannelTitle), line, text(T.commands.wrongChannel(["economía", "trabajos"])),
      ], { ephemeral: true })],
    },
    {
      id: "permitido", label: "Canal correcto",
      caption: "En cualquiera de los canales asignados, o en un hilo dentro de ellos, el comando funciona como siempre.",
      channel: "economía",
      messages: [reply("chambear", PRIMARY, [
        text(`${YOU} trabajó duro y ganó **120** monedas.`), line,
        { type: "buttons", buttons: [{ emoji: "⏰", label: E.reminders.buttonLabel }] },
      ])],
    },
  ],

  despedida: [
    {
      id: "aviso", label: "Alguien se va",
      caption: "Cuando un miembro sale del servidor, el bot lo anuncia en los canales elegidos en el panel.",
      channel: "general",
      messages: [{ container: { color: SECONDARY, blocks: [text(T.events.farewell(OTHER))] } }],
    },
  ],

  expulsion: [
    {
      id: "aviso", label: "Alguien es expulsado",
      caption: "Cuando un moderador expulsa a un miembro, el bot lo anuncia en los canales elegidos en el panel.",
      channel: "general",
      messages: [{ container: { color: SECONDARY, blocks: [text(T.events.kick(OTHER))] } }],
    },
  ],

  baneo: [
    {
      id: "aviso", label: "Alguien es baneado",
      caption: "Cuando un moderador banea a un miembro, el bot lo anuncia en los canales elegidos en el panel.",
      channel: "general",
      messages: [{ container: { color: SECONDARY, blocks: [text(T.events.ban(OTHER))] } }],
    },
  ],

  dados: [
    {
      id: "simple", label: "Una tirada",
      caption: "El texto después de la tirada aparece citado.",
      messages: [
        { user: YOU, content: "1d20+5 ataque al orco" },
        { replyTo: { user: YOU, text: "1d20+5 ataque al orco" }, content: "> ataque al orco\n🎲 `1d20+5` → [14] + 5 = **19**" },
      ],
    },
    {
      id: "varias", label: "Varias",
      caption: "Con 3# delante, la misma tirada se repite tres veces.",
      messages: [
        { user: YOU, content: "3#1d20+5" },
        {
          replyTo: { user: YOU, text: "3#1d20+5" },
          content: "🎲 `3#1d20+5`\n  → [8] + 5 = **13**\n  → [17] + 5 = **22**\n  → [2] + 5 = **7**",
        },
      ],
    },
    {
      id: "calculo", label: "Cálculo",
      caption: "Con r( ) el bot calcula sin tirar dados.",
      messages: [
        { user: YOU, content: "r(50-16)" },
        { replyTo: { user: YOU, text: "r(50-16)" }, content: "🧮 `r(50-16)` = **34**" },
      ],
    },
    {
      id: "canal", label: "Otro canal",
      caption: "Si las tiradas tienen canales asignados y escribes una en otro, el bot te dice dónde usarlas. El aviso se borra solo a los 10 segundos.",
      channel: "general",
      messages: [
        { user: YOU, content: "1d20+5 ataque al orco" },
        {
          replyTo:   { user: YOU, text: "1d20+5 ataque al orco" },
          container: { color: ERROR, blocks: [text(T.commands.wrongChannelTitle), line, text(T.commands.wrongChannelDice(["rol"])), line,
            // En Discord es una marca de tiempo que cuenta hacia atrás.
            text(T.commands.selfDestruct("en 10 segundos"))] },
        },
      ],
    },
  ],

  batalla: [
    {
      id: "bandos", label: "1. Bandos",
      caption: "Pulsa Enviar para crear la batalla.",
      modal: {
        title: B.setup.modalTitle,
        fields: [
          { label: B.setup.modalLabelSideA, placeholder: B.setup.modalPlaceholderA, value: RED },
          { label: B.setup.modalLabelSideB, placeholder: B.setup.modalPlaceholderB, value: BLUE },
        ],
        to: "unirse",
      },
    },
    {
      id: "unirse", label: "2. Unirse",
      caption: "Pulsa Rojos para elegir personaje.",
      messages: [{
        content: B.setup.battleStarted(RED, BLUE),
        embed:   battleEmbed(0, EMPTY_HINT, EMPTY_HINT),
        buttons: joinButtons("personaje"),
      }],
    },
    {
      id: "personaje", label: "3. Personaje",
      caption: "Elige a Rocky. Este mensaje solo lo ves tú.",
      messages: [{
        ephemeral: true,
        content:   B.setup.chooseCharacter(RED),
        select:    { placeholder: B.setup.characterPickerPlaceholder(RED), options: [ROCKY, MONTY], to: "listos" },
      }],
    },
    {
      id: "listos", label: "4. Listos",
      caption: "Con un personaje por bando ya se puede comenzar.",
      messages: [
        {
          content: B.setup.battleStarted(RED, BLUE),
          embed:   battleEmbed(0, fighter(YOU, ROCKY, 60, 60), fighter(OTHER, MONTY, 48, 48)),
          buttons: joinButtons("personaje"),
        },
        { ephemeral: true, content: B.setup.joined(ROCKY, RED, 60) },
      ],
    },
    {
      id: "comenzar", label: "5. Turnos",
      caption: "El bot tira la iniciativa y avisa a quién le toca. Pulsa Atacar.",
      messages: [
        {
          content: B.setup.battleInProgress(RED, BLUE),
          embed:   battleEmbed(1, fighter(YOU, ROCKY, 60, 60), fighter(OTHER, MONTY, 48, 48), initiative(ROCKY)),
        },
        { content: B.setup.initiativesReady(`1. **${ROCKY}** — 19\n2. **${MONTY}** — 12`) },
        { content: B.flow.initialTurnHeader(YOU, ROCKY, ACTIVE_MARKER), buttons: turnButtons },
      ],
    },
    {
      id: "movimiento", label: "6. Atacar",
      caption: "Elige un movimiento. Solo lo ves tú.",
      messages: [{
        ephemeral: true,
        content:   B.attack.movePickerPrompt(ROCKY),
        select:    { placeholder: B.attack.movePickerPlaceholder, options: [MOVE, "Lanzarrocas"], to: "postear" },
      }],
    },
    {
      id: "postear", label: "7. Postear",
      caption: "Ves las tiradas antes que nadie. Escribe tu rol y pulsa Postear.",
      messages: [{
        ephemeral: true,
        content:   `${attackDetail}\n\n${B.attack.rpHint}`,
        buttons:   [{ label: B.attack.postButtonLabel, style: "success", to: "resultado" }],
      }],
    },
    {
      id: "resultado", label: "8. Resultado",
      caption: "El ataque se aplica y el turno pasa al siguiente.",
      messages: [
        {
          content: B.summary.hit(ROCKY, 9, MONTY, MOVE),
          buttons: [{ label: B.attack.infoButtonLabel, style: "secondary", to: "postear" }],
        },
        {
          content: B.flow.turnHeader(OTHER, MONTY, ACTIVE_MARKER),
          buttons: turnButtons.map(({ to, ...b }) => b),
        },
      ],
    },
    {
      id: "final", label: "9. Final",
      caption: "Termina cuando un bando se queda sin personajes activos.",
      messages: [{ content: `${B.end.winner(RED)}\n${B.end.finishedTag}` }],
    },
  ],

  "finalizar-batalla": [
    {
      id: "menu", label: "Menú",
      caption: "Clic derecho en el mensaje de la batalla, Aplicaciones, Finalizar batalla.",
      messages: [{
        content: B.setup.battleInProgress(RED, BLUE),
        embed:   battleEmbed(3, fighter(YOU, ROCKY, 42, 60), fighter(OTHER, MONTY, 15, 48)),
        menu:    { items: ["Responder", "Copiar texto", "Aplicaciones"], active: T.commands.battleEnd.name, to: "cerrada" },
      }],
    },
    {
      id: "cerrada", label: "Cerrada",
      caption: "El aviso lo ve todo el canal. La confirmación, solo tú.",
      messages: [
        { content: B.end.manuallyFinished(RED, BLUE, YOU) },
        { ephemeral: true, content: B.end.finished },
      ],
    },
    {
      id: "otro", label: "Otro mensaje",
      caption: "Si eliges un mensaje que no es una batalla.",
      messages: [{ ephemeral: true, content: B.end.messageNotABattle }],
    },
  ],
};
