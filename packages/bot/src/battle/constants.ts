// -------- Embed --------
export const EMBED_TITLE          = "⚔️ Batalla";

// -------- Field names --------
export const ROUND_FIELD           = "Ronda";
export const PARTICIPANTS_LEGACY   = "Participantes"; // legacy single field, read-only fallback
export const INIT_FIELD            = "Iniciativa";
export const PENDING_INIT_FIELD    = "Iniciativa pendiente";
export const WEATHER_FIELD         = "Clima";
export const TERRAIN_FIELD         = "Terreno";
export const WINNER_FIELD          = "Ganador";

// -------- Side labels (customizable per-battle via /battle init modal) --------
export const DEFAULT_SIDE_A_LABEL = "Lado A";
export const DEFAULT_SIDE_B_LABEL = "Lado B";
export const SIDES_DESC_RE        = /^\*\*(.+?)\*\*\s+vs\s+\*\*(.+?)\*\*$/;

export function parseSidesDescription(desc: string | null | undefined): { a: string; b: string } {
  const m = (desc ?? "").match(SIDES_DESC_RE);
  if (!m) return { a: DEFAULT_SIDE_A_LABEL, b: DEFAULT_SIDE_B_LABEL };
  return { a: m[1], b: m[2] };
}

export function sidesDescription(labelA: string, labelB: string): string {
  return `**${labelA}** vs **${labelB}**`;
}

export function participantsFieldName(label: string): string {
  return `${label} - Participantes`;
}

// -------- Line markers + hints --------
export const EMPTY_HINT       = "— sin participantes —";
export const FORMAT_HINT      = "`[Usuario] Personaje(HP/HP) — Efectos`"; // legacy filter
export const ESCAPED_MARKER   = "[Escapó]";
export const ACTIVE_MARKER    = "📍";

// -------- Sides --------
export const SIDE_A = "A" as const;
export const SIDE_B = "B" as const;
export type Side = typeof SIDE_A | typeof SIDE_B;

// -------- Winner sentinel --------
export const WINNER_DRAW = "DRAW";

// -------- Regexes --------
// Groups: 1=side(opt), 2=userId, 3=name
export const PARTICIPANT_LINE_RE    = /^(?:\[([AB])\]\s+)?\[<@!?(\d+)>\]\s+\*\*(.+?)\*\*\(/;
// Groups: 1=side(opt), 2=userId, 3=name, 4=currentHp, 5=maxHp, 6=characterId(opt)
export const PARTICIPANT_LINE_HP_RE = /^(?:\[([AB])\]\s+)?\[<@!?(\d+)>\]\s+\*\*(.+?)\*\*\((-?\d+)\/(-?\d+)\)(?:\s+\[#([^\]\s]+)\])?/;
export const INIT_LINE_ROLLING_RE   = /^\[<@!?(\d+)>\]\s+\*\*(.+?)\*\*\s+—\s+(-?\d+)$/;
export const INIT_LINE_FINAL_RE     = /^(\d+)\.\s+(?:\[\*\]\s+)?\[<@!?(\d+)>\]\s+\*\*(.+?)\*\*\s+—\s+(-?\d+)$/;
export const STAT_TOKEN_RE          = /^([A-Z_]+?)([+\-]\d+)$/;
export const FIELD_ENTRY_RE         = /^([A-Z_]+)\s+·\s+(\d+)\s+turnos?/;

// -------- Component custom IDs --------
export const INIT_MODAL_ID           = "battle:init:modal";
export const INIT_MODAL_LABEL_A      = "labelA";
export const INIT_MODAL_LABEL_B      = "labelB";
export const TURN_ATTACK_BUTTON_PREFIX = "battle:turn:attack:";
export const TURN_ESCAPE_BUTTON_PREFIX = "battle:turn:escape:";
export const TURN_MOVE_SELECT_PREFIX   = "battle:turn:move:";
export const TURN_POST_BUTTON_PREFIX   = "battle:turn:post:";
export const TURN_INFO_BUTTON_PREFIX   = "battle:turn:info:";

// -------- Rules --------
export const MAX_TIEBREAK_ATTEMPTS   = 50;
export const HIT_THRESHOLD           = 10;  // hit lands when d20+mod >= this (nat20 always, nat1 never)
export const STAB_BONUS              = 4;
export const CRIT_MULTIPLIER         = 2;
export const MIN_DAMAGE              = 2;   // floor applied after defense when the attack connects
export const STAT_MODIFIER_MIN       = -3;  // min cumulative buff/debuff per stat
export const STAT_MODIFIER_MAX       = +3;  // max cumulative buff/debuff per stat
export const FIELD_DURATION          = 5;
export const WEATHER_DMG_FRACTION    = 16; // 1/16 max HP per turn
