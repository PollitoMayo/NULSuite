import type { EconomyCommandKind, EconomyOutcome, TransactionKind } from "../db/schema.js";

export interface EconomyUserDto {
  id:        string;
  guildId:   string;
  discordId: string;
  username:  string;
  money:     number;
  active:    boolean;
  isAdmin:   boolean;
  createdAt: string;
  updatedAt: string;
}

/** Miembro de un guild, sincronizado por el bot en `guild_members`.
 *  GET /guild-members?guildId= */
export interface GuildMemberDto {
  discordId:   string;
  username:    string;
  displayName: string;
  avatarUrl:   string | null;
}

/** PUT /economy/admins — reemplaza la lista completa de admins del guild,
 *  por Discord ID. Un miembro sin fila en `users` se registra al guardarlo. */
export interface EconomyAdminsRequest {
  guildId:    string;
  discordIds: string[];
}

export interface EconomyUserCreateRequest {
  guildId:   string;
  discordId: string;
  username:  string;
  money?:    number;
  /** Inventario inicial (p. ej. importado de UnbelievaBoat desde el panel). Si un item se
   *  repite, las cantidades se suman. */
  items?:    { itemId: string; quantity: number }[];
}

export interface EconomyUserUpdateRequest {
  username?:   string;
  active?:     boolean;
  /** Adds (positive) or subtracts (negative) from the user's balance. */
  moneyDelta?: number;
}

export interface ItemDto {
  id:          string;
  guildId:     string;
  name:        string;
  description: string;
  emoji:       string;
  price:       number;
  createdAt:   string;
  updatedAt:   string;
}

export interface ItemRequest {
  guildId:     string;
  name:        string;
  description: string;
  emoji:       string;
  price:       number;
}

export interface InventoryEntryDto {
  id:       string;
  userId:   string;
  itemId:   string;
  quantity: number;
  item?:    ItemDto;
}

export interface InventoryMutationRequest {
  itemId:   string;
  /** Positive to add, negative to remove. */
  delta:    number;
}

export interface EconomyCommandTextDto {
  id:      string;
  guildId: string;
  kind:    EconomyCommandKind;
  outcome: EconomyOutcome;
  text:    string;
}

export interface EconomyCommandTextRequest {
  guildId: string;
  outcome: EconomyOutcome;
  text:    string;
}

export interface EconomyCommandConfigDto {
  id:              string;
  guildId:         string;
  kind:            EconomyCommandKind;
  cooldownSeconds: number;
  minPayout:       number;
  maxPayout:       number;
  successRate:     number;
  minFine:         number;
  maxFine:         number;
}

export interface EconomyCommandConfigRequest {
  cooldownSeconds: number;
  minPayout:       number;
  maxPayout:       number;
  successRate:     number;
  minFine:         number;
  maxFine:         number;
}

export interface EconomyCommandBundleDto {
  config:        EconomyCommandConfigDto;
  successTexts:  EconomyCommandTextDto[];
  failTexts:     EconomyCommandTextDto[];
}

export interface RewardItemDto {
  id:       string;
  itemId:   string;
  quantity: number;
  item?:    ItemDto;
}

export interface RewardDto {
  id:          string;
  guildId:     string;
  name:        string;
  description: string;
  money:       number;
  items:       RewardItemDto[];
  createdAt:   string;
  updatedAt:   string;
}

export interface RewardItemInput {
  itemId:   string;
  quantity: number;
}

export interface RewardRequest {
  guildId:     string;
  name:        string;
  description: string;
  money:       number;
  items:       RewardItemInput[];
}

export interface EconomyTransactionDto {
  id:            string;
  guildId:       string;
  userId:        string;
  kind:          TransactionKind;
  moneyDelta:    number;
  itemId:        string | null;
  itemQuantity:  number;
  rewardId:      string | null;
  fromDiscordId: string | null;
  fromUsername:  string | null;
  note:          string;
  createdAt:     string;
  item?:         ItemDto;
}

export interface InfoTextDto {
  id:        string;
  guildId:   string;
  text:      string;
  createdAt: string;
}

export interface InfoTextRequest {
  guildId: string;
  text:    string;
}

/** GET /commands?guildId= — comandos del bot con sus canales asignados
 *  (vacío = cualquiera) y los canales de texto disponibles en el guild. */
export interface CommandChannelsDto {
  commands: {
    name:                string;
    /** Descripción del código. */
    description:         string;
    /** Descripción editada desde el panel, o null si usa la del código. */
    descriptionOverride: string | null;
    /** "slash" o "message" (detectado en el chat, sin comando). */
    kind:                string;
    channelIds:          string[];
  }[];
  channels: { id: string; name: string; categoryName: string | null }[];
}

/** PUT /commands/:name/description — `description: null` vuelve a la del
 *  código. Discord exige entre 1 y 100 caracteres. */
export interface CommandDescriptionRequest {
  description: string | null;
}

/** PUT /commands/:name/channels — reemplaza la lista. Vacía = cualquier canal. */
export interface CommandChannelsRequest {
  guildId:    string;
  channelIds: string[];
}
