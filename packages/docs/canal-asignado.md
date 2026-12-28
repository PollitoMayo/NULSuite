# 📍 Canal asignado

Cada comando puede quedar amarrado a uno o más canales del servidor. Así, por ejemplo, `/chambear` y `/crimen` solo funcionan en `#economía` y `#trabajos`.

<Preview name="canal-asignado" />

## Cómo se configura

En la app de escritorio, entra a **B.E.L.L → Comandos**. Cada comando muestra sus canales permitidos:

- Usa **+ Agregar canal…** para sumar un canal. Puedes agregar todos los que quieras.
- Pulsa la **×** de un canal para quitarlo, o **Quitar todos** para que el comando vuelva a funcionar en cualquier canal.

Los cambios se aplican de inmediato, sin reiniciar el bot.

## Detalles

- Los hilos cuentan como su canal: si el comando está asignado a `#economía`, también funciona en los hilos de `#economía`.
- Si alguien lo usa en otro canal, el bot no lo ejecuta y responde con el aviso de arriba, que solo ve quien usó el comando.
- Cada servidor tiene su propia configuración.
- La detección de dados también se puede limitar, en **B.E.L.L → Eventos**. Fuera de sus canales el bot no tira y avisa dónde se puede, con un mensaje que se borra solo a los 10 segundos.
- La **despedida**, la **expulsión** y el **baneo** funcionan al revés: sus canales son dónde se anuncia que alguien se fue, fue expulsado o fue baneado. Sin canales, no se anuncia. Ver [Despedida](/comandos/despedida), [Expulsión](/comandos/expulsion) y [Baneo](/comandos/baneo).
- Los recordatorios de `/chambear` y `/crimen` nombran los canales asignados, para que sepas dónde volver a usarlos.
