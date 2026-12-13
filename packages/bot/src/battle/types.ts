import type { Side } from "./constants.js";

export interface CharacterLite {
  id:        string;
  name:      string;
  superName: string;
  discord:   string;
  archetype: string;
  ability:   string;
  type1:     string;
  type2:     string;
  moveset:   string; // comma-separated move IDs
}

export interface ParticipantFields {
  side?:        Side | null;
  userId:       string;
  name:         string;
  currentHp:    number;
  maxHp:        number;
  characterId?: string | null;
  effects?:     string[];
  escaped?:     boolean;
}

export interface ParticipantParsed {
  side:        Side | null;
  userId:      string;
  name:        string;
  currentHp:   number;
  maxHp:       number;
  characterId: string | null;
  effects:     string[];
  escaped:     boolean;
  raw:         string;
}

export interface InitEntry {
  userId:     string;
  name:       string;
  initiative: number;
}

export interface FieldEntry {
  value:     string;
  turnsLeft: number;
}

export interface ConditionCheckResult {
  messages:        string[];
  hpDelta:         number;
  /** Individual damage amounts from each cc source (BRN/PSN/weather/...), positive numbers only. */
  hpDamages:       number[];
  canAct:          boolean;
  toRemove:        string[];
  toAdd:           string[];
  counterUpdates:  { base: string; newN: number }[];
  blockingReason?: string;
  ccRolls:         Record<string, number[]>;
}

export interface EndOfTurnCheckResult {
  messages:       string[];
  hpDelta:        number;
  hpDamages:      number[];
  counterUpdates: { base: string; newN: number }[];
  toRemove:       string[];
  eotRolls:       Record<string, number[]>;
}

export interface TurnContext {
  character?: CharacterLite;
  weather?:   FieldEntry | null;
  terrain?:   FieldEntry | null;
}
