# `/nul battle init` — flujo paso a paso

Guía de qué pasa cuando alguien ejecuta `/nul battle init`, qué componente dispara cada reacción, y en qué archivo vive cada handler.

Todas las rutas son relativas a `packages/bot/src/`.

---

## Diagrama general

```
Usuario: /nul battle init
   │
   ▼
┌─────────────────────────────────────────────────────┐
│ events/interactionCreate.ts                         │
│   isChatInputCommand → "nul" → subgroup "battle"    │
│     → subcommand "init" → commands/battle/init.ts   │
└─────────────────────────────────────────────────────┘
   │
   ▼  interaction.showModal(...)
┌─────────────────────────────────────────────────────┐
│ MODAL  customId: "battle:init:modal"                │
│   TextInput "labelA"                                │
│   TextInput "labelB"                                │
└─────────────────────────────────────────────────────┘
   │
   ▼  submit
┌─────────────────────────────────────────────────────┐
│ events/interactionCreate.ts                         │
│   isModalSubmit → id === INIT_MODAL_ID              │
│     → handleInitModalSubmit                         │
│   battle/init-components.ts                         │
└─────────────────────────────────────────────────────┘
   │
   ▼  channel.send() + createBattle() + interaction.reply()
┌─────────────────────────────────────────────────────┐
│ MENSAJE DE BATALLA (persistente)                    │
│   embed: buildEmptyBattleEmbed(labelA, labelB)      │
│   components: buildInitButtons(labelA, labelB)      │
│     [Lado A: Primary]  customId "battle:init:side:A"│
│     [Lado B: Secondary] customId "battle:init:side:B"│
│     [Comenzar: Success] customId "battle:init:start"│
│                                                     │
│ DB: INSERT INTO battles (channel_id, starter_msg_id,│
│       label_a, label_b, status='SETUP', round=0)    │
└─────────────────────────────────────────────────────┘
   │
   ├── click "Lado A" o "Lado B" ──────────────┐
   │                                            │
   ▼                                            │
┌────────────────────────────────────────┐     │
│ interactionCreate.ts                   │     │
│   isButton → startsWith                │     │
│     INIT_SIDE_BUTTON_PREFIX            │     │
│       → handleInitSideButton           │     │
│ battle/init-components.ts              │     │
└────────────────────────────────────────┘     │
   │                                            │
   ▼  interaction.reply({ ephemeral, ... })    │
┌────────────────────────────────────────┐     │
│ EPHEMERAL (solo el que clickeó)        │     │
│   StringSelectMenu                     │     │
│   customId: "battle:init:char:<A|B>:<starterMessageId>"│
│   options: loadCharacters()  ← Sheets  │     │
└────────────────────────────────────────┘     │
   │                                            │
   ▼  pick character                            │
┌────────────────────────────────────────┐     │
│ interactionCreate.ts                   │     │
│   isStringSelectMenu → startsWith      │     │
│     INIT_CHAR_SELECT_PREFIX            │     │
│       → handleInitCharSelect           │     │
│ battle/init-components.ts              │     │
│                                        │     │
│   getBattleByMessage(ch, starterMsgId) │     │
│   getParticipant(battleId, user, char) │     │
│     ├─ existe, mismo lado → remove     │     │
│     ├─ existe, otro lado  → moveSide   │     │
│     └─ no existe          → add        │     │
│   listParticipants(battleId)           │     │
│   renderBattleEmbed(battle, parts)     │     │
│   starter.edit({ embeds: [newEmbed] }) │     │
│   interaction.update({ ack })          │     │
└────────────────────────────────────────┘     │
                                                │
   ┌────────────────────────────────────────────┘
   │  click "Comenzar"
   ▼
┌────────────────────────────────────────┐
│ interactionCreate.ts                   │
│   isButton → id === INIT_START_BUTTON_ID│
│     → handleInitStartButton            │
│ battle/init-components.ts              │
│                                        │
│   valida status=SETUP, >=2 vivos       │
│   rolls d20+SPD en memoria (silencioso)│
│   tie-break silencioso                 │
│   DB: updateParticipantInitiative,     │
│       setActiveParticipant,            │
│       setBattleRound(1),               │
│       setBattleStatus(ACTIVE),         │
│       createBattleRound(1)             │
│   renderBattleEmbed desde DB → edit    │
│   channel.send "Iniciativa lista +     │
│    turno de <@user>" con               │
│    [Atacar, Escapar]                   │
└────────────────────────────────────────┘
```

---

## Mapa de archivos y responsabilidades

### Entrada del slash command
`commands/battle/init.ts` → el subcomando `/nul battle init`
- `execute(interaction)` arma el `ModalBuilder` con `customId = INIT_MODAL_ID` y los dos `TextInput`. Llama `interaction.showModal(modal)`.
- No publica nada en el canal todavía; el modal es privado al que ejecutó.

### Despachador central
`events/interactionCreate.ts` → recibe TODAS las interacciones del bot.
Ramifica por tipo:

| Rama                            | Dispara si                          | Va a                                                         |
|---------------------------------|-------------------------------------|--------------------------------------------------------------|
| `interaction.isChatInputCommand`| `/nul battle init`                  | `init.execute(interaction)`                                  |
| `interaction.isButton`          | `id.startsWith("battle:init:side:")`| `handleInitSideButton(interaction)`                          |
| `interaction.isButton`          | `id === "battle:init:start"`        | `handleInitStartButton(interaction)`                         |
| `interaction.isButton`          | `id === "battle:turn:attack"`       | `handleTurnAttackButton(interaction)` (turno)                |
| `interaction.isButton`          | `id === "battle:turn:escape"`       | `handleTurnEscapeButton(interaction)` (turno)                |
| `interaction.isStringSelectMenu`| `id.startsWith("battle:init:char:")`| `handleInitCharSelect(interaction)`                          |
| `interaction.isStringSelectMenu`| `id === "battle:turn:move"`         | `handleTurnMoveSelect(interaction)`                          |
| `interaction.isModalSubmit`     | `id === "battle:init:modal"`        | `handleInitModalSubmit(interaction)`                         |

### Handlers del flujo init
`battle/init-components.ts` → todo lo referente a `init`:

| Función                        | Qué hace                                                                                                                                           |
|--------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------|
| `buildInitButtons(a, b)`       | Fabrica la ActionRow con 3 botones: Lado A (Primary), Lado B (Secondary), Comenzar (Success)                                                       |
| `handleInitModalSubmit`        | Lee los labels del modal, los sanitiza, postea el mensaje de batalla en el canal, inserta en DB vía `createBattle(...)`, responde ephemeral        |
| `handleInitSideButton`         | Lee labels del embed, carga personajes de Sheets, abre un `StringSelectMenu` ephemeral con `customId = battle:init:char:<side>:<starterMessageId>` |
| `handleInitCharSelect`         | Lookup battle por message id, aplica add/move/remove del participante según corresponda, re-renderiza el embed desde DB                            |
| `handleInitStartButton`        | Valida y lanza iniciativa. Hoy aún lee del embed; **Fase 2 lo migra a DB** (pendiente)                                                             |

### Base de datos
`db/battles.ts` → repositorio (funciones puras sobre Drizzle):
- `createBattle({ guildId, channelId, starterMessageId, labelA, labelB })`
- `getBattleByMessage(channelId, starterMessageId)`
- `getParticipant(battleId, userId, characterId)`
- `addParticipant({ battleId, userId, characterId, displayName, side, hp, maxHp })`
- `moveParticipantSide(participantId, side)`
- `removeParticipant(participantId)`
- `listParticipants(battleId)`

`db/schema.ts` define las tres tablas:
- **`battles`** — id, labels, round, `status` (SETUP/ACTIVE/ENDED), `active_effect` jsonb `{ weather, terrain }`
- **`battle_participants`** — hp/maxHp, `stat_modifiers` jsonb, `conditions` jsonb[], initiative, isActive, isEscaped
- **`battle_rounds`** — round_number, active_effect, startedAt/endedAt

### Render del embed
`battle/render.ts` → `renderBattleEmbed(battle, participants)` produce el `EmbedBuilder` a partir del estado en DB. Mantiene el mismo formato que la pipeline anterior para que los parsers legacy (`getAllParticipantLines`, `parseSidesDescription`) sigan funcionando mientras la migración incremental avanza.

---

## Custom IDs — tabla de referencia

Definidos en `battle/constants.ts` o en el archivo del componente:

| Constante                      | Valor                     | Dónde se dispara            | Dónde se maneja                 |
|--------------------------------|---------------------------|-----------------------------|---------------------------------|
| `INIT_MODAL_ID`                | `battle:init:modal`       | Al submit del modal         | `handleInitModalSubmit`         |
| `INIT_MODAL_LABEL_A`           | `labelA`                  | TextInput del modal         | lectura en `handleInitModalSubmit` |
| `INIT_MODAL_LABEL_B`           | `labelB`                  | TextInput del modal         | lectura en `handleInitModalSubmit` |
| `INIT_SIDE_BUTTON_PREFIX`      | `battle:init:side:`       | Clic en "Lado A" / "Lado B" | `handleInitSideButton`          |
| `INIT_CHAR_SELECT_PREFIX`      | `battle:init:char:`       | Selección de personaje      | `handleInitCharSelect`          |
| `INIT_START_BUTTON_ID`         | `battle:init:start`       | Clic en "Comenzar"          | `handleInitStartButton`         |
| `TURN_ATTACK_BUTTON_ID`        | `battle:turn:attack`      | Clic en "Atacar"            | `handleTurnAttackButton`        |
| `TURN_ESCAPE_BUTTON_ID`        | `battle:turn:escape`      | Clic en "Escapar"           | `handleTurnEscapeButton`        |
| `TURN_MOVE_SELECT_ID`          | `battle:turn:move`        | Selección de movimiento     | `handleTurnMoveSelect`          |

---

## Ejemplo de una sesión completa

```
1. @User1 ejecuta  /nul battle init
2. Discord muestra modal → User1 escribe "Rojos" y "Azules" → submit
3. Bot postea en el canal:
     ⚔️ Batalla iniciada. ¿Quién se une? **Rojos** vs **Azules**
     [embed vacío]
     [Rojos] [Azules] [Comenzar]
   DB: battles row creada (status=SETUP, round=0, labels=Rojos/Azules)

4. @User2 clickea "Rojos"
   → ephemeral: "Elige tu personaje para Rojos:" + selector
5. @User2 elige Rocky
   → DB: battle_participants row (side=A, hp=60/60)
   → embed re-renderizado desde DB
   → ephemeral ack: "Te uniste a Rojos con Rocky (60/60 HP)."

6. @User3 clickea "Azules" → elige Monty
   → DB: battle_participants row (side=B, hp=48/48)
   → embed actualizado

7. @User1 clickea "Comenzar"
   → rolls silenciosos + tie-break en memoria
   → DB: initiative por cada participante, isActive al de mayor,
         battle.round=1, battle.status=ACTIVE, battle_rounds(1) creada
   → embed re-renderizado desde DB (Ronda=1, Iniciativa poblada, [*] en el 1)
   → content del starter cambia a "Batalla en curso — A vs B", components=[]
   → Bot postea:
       ✅ Iniciativa lista
       ▶️ Ronda 1 — turno de @User2 Rocky 📍
       [Atacar] [Escapar]
```

---

## Estado de la migración

- **Fase 1** ✅ `/battle init` + joins → DB. Embed render desde DB.
- **Fase 2** ✅ Iniciativa final + `battle_rounds` + flag `isActive` → DB. `advanceTurn` sincroniza DB al final (active + round + battleRound).
- **Fase 3** ⏳ `handleTurnMoveSelect` y `handleTurnEscapeButton` migran HP / stat_modifiers / conditions / active_effect a DB. El embed pasará a ser render puro.
