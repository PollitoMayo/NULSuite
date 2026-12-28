# NUL Suite

Monorepo del ecosistema **NUL**: un bot de Discord para un RPG estilo Pokémon, un servidor REST que expone los datos del juego (persistidos en Google Sheets) y una app de escritorio de administración.

Todo el código es **TypeScript**, gestionado como workspace de **pnpm** y desplegado en una **TrueNAS SCALE** vía Docker Compose.

---

## Paquetes

El monorepo vive en `packages/` y contiene cinco paquetes independientes publicados como workspace:

| Paquete | Carpeta | Qué es |
|---|---|---|
| `@nul/bot` | `packages/bot` | Bot de Discord (discord.js v14). Expone los comandos de slash: `/ping`, `/users`, `/battle …` |
| `@nul/server` | `packages/server` | API REST con Fastify. Lee/escribe Google Sheets y sirve los datos del RPG (personajes, movimientos, habilidades, arquetipos, pokédex, super-clases). |
| `@nul/desktop` | `packages/desktop` | App de escritorio (Electron + React 19 + Vite) para administrar el contenido del RPG a través de la API. |
| `@nul/shared` | `packages/shared` | Tipos y modelos compartidos entre bot, server y desktop (tipos de Pokémon, categorías, stats, condiciones, habilidades, arquetipos, efectos, DTOs de API). |
| `@nul/docs` | `packages/docs` | Sitio de documentación de los comandos (VitePress), con vistas previas estilo Discord. Se publica en Cloudflare Pages. |

Los demás paquetes importan `@nul/shared` con `workspace:*`, así que un cambio en un modelo compartido se propaga a todos.

---

## Arquitectura

```
                 ┌────────────────────┐
                 │   Google Sheets    │  ← fuente de verdad (datos del RPG)
                 └─────────┬──────────┘
                           │  googleapis
                           ▼
 ┌────────────────────────────────────────────┐
 │           @nul/server (Fastify)            │
 │  REST /api/* con JWT · CORS · Sentry       │
 └───────┬─────────────────────────┬──────────┘
         │                         │
   SERVER_URL                      │
         │                         │
         ▼                         ▼
 ┌────────────────┐        ┌─────────────────────┐
 │   @nul/bot     │        │   @nul/desktop      │
 │ discord.js v14 │        │ Electron + React 19 │
 │ Slash commands │        │ UI de administración │
 └───────┬────────┘        └─────────────────────┘
         │
         ▼
   ┌───────────┐
   │  Discord  │
   └───────────┘
```

- El **server** es la única puerta a Google Sheets. Nadie más toca la hoja directamente.
- El **bot** consume el server (`SERVER_URL`) y además usa `googleapis` directamente para ciertos reads.
- El **desktop** se autentica contra `/api/auth` (JWT) y gestiona el contenido vía las rutas CRUD.

---

## Estructura de carpetas (resumen)

```
NUL-Bot/
├── docker-compose.yml          # Stack de producción (bot + server)
├── pnpm-workspace.yaml
├── tsconfig.base.json
└── packages/
    ├── bot/
    │   ├── Dockerfile
    │   ├── docker-compose.dev.yml
    │   └── src/
    │       ├── index.ts              # Arranque del cliente de Discord
    │       ├── deploy-commands.ts    # Registro de slash commands
    │       ├── handlers/             # Carga dinámica de comandos y eventos
    │       ├── events/               # ready, interactionCreate
    │       ├── commands/             # ping, users, battle/*
    │       ├── battle/               # Motor de combate (iniciativa, turnos, dados, efectos…)
    │       ├── services/sheets.ts    # Acceso a Sheets
    │       └── types/
    ├── server/
    │   ├── Dockerfile
    │   └── src/
    │       ├── index.ts
    │       ├── plugins/              # cors, jwt
    │       ├── routes/               # auth, characters, abilities, moves,
    │       │                         #  archetypes, pokedex, super-classes, sheets
    │       └── services/sheets.ts
    ├── desktop/
    │   ├── electron.vite.config.ts
    │   ├── electron-builder.yml
    │   └── src/
    │       ├── main/                 # Proceso Electron
    │       ├── preload/
    │       └── renderer/             # React UI (pages, components, hooks)
    └── shared/
        └── src/
            ├── pokemon/              # pokemon-type, pokemon-category
            ├── rpg/                  # ability, archetype, condition, effects, move, stat, super-class
            └── types/                # api, sheets
```

---

## Requisitos

- **Node.js 22**
- **pnpm 9**
- Un **bot de Discord** (token + client id + guild id para desarrollo)
- Una **Google Service Account** con permisos sobre la Spreadsheet del RPG

---

## Variables de entorno

### `packages/server/.env.dev` (y `.env.prod` en despliegue)

```
PORT=3000
HOST=0.0.0.0
NODE_ENV=development
JWT_SECRET=...
GOOGLE_SPREADSHEET_ID=...
GOOGLE_SERVICE_ACCOUNT_EMAIL=...
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
SENTRY_DSN=...
```

### `packages/bot/.env.dev` (y `.env.prod`)

```
DISCORD_TOKEN=...
CLIENT_ID=...
GUILD_ID=...           # Solo dev: registra comandos en un servidor (instantáneo)
SERVER_URL=http://localhost:3000
SENTRY_DSN=...
```

> En **producción** los slash commands se registran de forma **global** (propagación ~1 h). En **desarrollo** se registran **guild-scoped** y aparecen al instante.

> `.env.prod` está en `.gitignore`.

---

## Desarrollo local

Instalar dependencias en la raíz:

```bash
pnpm install
```

Arrancar cada paquete (en terminales separadas):

```bash
pnpm dev:server      # Fastify con tsx watch (puerto 3000)
pnpm dev:bot         # Bot con tsx watch
pnpm dev:desktop     # Electron + Vite en modo dev
pnpm dev:docs        # Documentación en http://localhost:5174
```

Registrar los slash commands en el guild de desarrollo:

```bash
pnpm deploy:commands
```

Build de todo:

```bash
pnpm build           # Primero @nul/shared, luego el resto en paralelo
```

Preview del desktop empaquetado:

```bash
pnpm preview:desktop
```

---

## Despliegue (producción)

El `docker-compose.yml` de la raíz corre **bot + server** usando imágenes ya publicadas en GHCR:

- `ghcr.io/pollitomayo/nul-server:latest`
- `ghcr.io/pollitomayo/nul-bot:latest`

El bot espera al server vía `depends_on` y le habla por la red interna de Docker (`http://server:3000`).

En el host (TrueNAS SCALE) basta con un `.env` con los secretos y:

```bash
docker compose pull
docker compose up -d
```

El desktop se distribuye aparte (empaquetado con `electron-builder`, ver `pnpm --filter @nul/desktop package`) y tiene auto-update vía `electron-updater`.

**UnbelievaBoat (opcional):** para importar dinero e items al agregar un usuario, cada admin pega un token en **Ajustes → UnbelievaBoat** de la app de escritorio (se guarda cifrado en ese computador, no va en el build). El token se crea en <https://unbelievaboat.com/applications> y la aplicación tiene que estar autorizada en cada servidor de Discord.

---

## Observabilidad

- **Sentry** está inicializado en bot (`@sentry/node`), server (`@sentry/node`) y desktop (`@sentry/electron`). Cada uno usa su propio DSN (`BOT_SENTRY_DSN`, `SERVER_SENTRY_DSN`, …).
- El server usa el logger nativo de Fastify.

---

## Scripts raíz

| Script | Qué hace |
|---|---|
| `pnpm dev:bot` | Bot en modo watch |
| `pnpm dev:server` | Server en modo watch |
| `pnpm dev:desktop` | Desktop (electron-vite) en modo dev |
| `pnpm build` | Build de `@nul/shared` y luego el resto en paralelo |
| `pnpm start:bot` | Build + arrancar bot en modo producción |
| `pnpm start:server` | Build + arrancar server en modo producción |
| `pnpm start` | Build + arrancar bot y server juntos |
| `pnpm deploy:commands` | Registrar slash commands del bot |
| `pnpm preview:desktop` | Build + preview del desktop |
