# @nul/docs

Documentación de los comandos del bot, hecha con VitePress.

```bash
pnpm dev:docs     # http://localhost:5174, se actualiza al guardar
pnpm build:docs   # deja el sitio en packages/docs/.vitepress/dist
```

## Qué editar

| Para cambiar | Edita |
|---|---|
| La explicación de un comando | `comandos/<comando>.md` |
| El menú o la ficha de un comando | `.vitepress/data/commands.ts` |
| La conversación con B.E.L.L. del inicio | `.vitepress/data/bell.ts` |
| Una vista previa | `.vitepress/data/previews.ts` |

Casi todos los textos del bot y sus colores se importan de `packages/bot/src`, así que cambian solos al volver a publicar. Las excepciones son las frases de `/chambear` y `/crimen`, los resultados de dados y la descripción de `/info`, que están escritos aquí. Las vistas previas muestran las frases por defecto, no las configuradas en cada servidor.

Para documentar un comando nuevo: agrégalo a `commands.ts`, crea sus escenas en `previews.ts` y su página en `comandos/`.

## Publicación en Cloudflare Pages

Cada push a `main` publica el sitio. Configuración del proyecto:

| Campo | Valor |
|---|---|
| Production branch | `main` |
| Framework preset | None |
| Build command | `pnpm install --frozen-lockfile --filter @nul/docs && pnpm build:docs` |
| Build output directory | `packages/docs/.vitepress/dist` |
| Root directory | vacío |
| Variable de entorno | `SKIP_DEPENDENCY_INSTALL` = `1` |

La variable evita instalar las dependencias del bot y de la app de escritorio, que el sitio no necesita.
