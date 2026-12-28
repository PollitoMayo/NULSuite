/** Conversación del inicio. Los enlaces se escriben como en Markdown. */
import { DEFAULT_INFO_TEXTS } from "../../../shared/src/db/info-defaults";

/** Frases reales de /info: B.E.L.L. saluda con una y contesta con ellas a lo que no entiende. */
export const infoTexts = DEFAULT_INFO_TEXTS;
export const greeting = DEFAULT_INFO_TEXTS[0];

export const questions: { ask: string; answer: string }[] = [
  {
    ask: "¿Quién eres?",
    answer: "Soy **B.E.L.L.**, la mejor asistente digital de NUL. También soy la única, pero eso es un detalle.",
  },
  {
    ask: "¿Cómo gano monedas?",
    answer: "Trabajando, héroe. Prueba con [/chambear](/comandos/chambear).\n\nO delinque con [/crimen](/comandos/crimen). Paga mejor, *hasta que te pillan*.",
  },
  {
    ask: "¿En qué las gasto?",
    answer: "En la [/tienda](/comandos/tienda). Lo que compres queda en tu [/inventario](/comandos/inventario), por si algún día decides ser útil.",
  },
  {
    ask: "¿Qué más sabes hacer?",
    answer: "Está todo en el menú, ordenado y explicado. **No me hagas leértelo.**",
  },
];
