# Si un comando no aparece

Los comandos se activan por grupos en la configuración del bot:

| Grupo | Variables que deben valer `TRUE` |
|---|---|
| Monedas, items y `/recompensa` | `ECONOMY_ENABLED` |
| `/batalla` y Finalizar batalla | `BATALLAS_HABILITADAS` y `COMANDOS_LEGACY_HABILITADOS` |

`/info` y los dados no dependen de estas variables. Después de cambiarlas hay que volver a registrar los comandos en Discord.
