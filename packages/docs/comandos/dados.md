# 🎲 Tirar dados

<CommandHeader name="dados" />

Escribe la tirada en el chat y el bot responde. No hace falta ningún comando.

<Preview name="dados" />

## Cómo se usa

La tirada debe ir al principio del mensaje. Lo que escribas después aparece citado en la respuesta.

| Escribes | Qué hace |
|---|---|
| `d20` | Tira un dado de 20 caras |
| `3d6+2` | Tira tres dados de 6 y suma 2 |
| `4#1d20+5` | Repite `1d20+5` cuatro veces, con un resultado por línea |
| `r(50-16)` | Calcula sin tirar dados |

## Detalles

- Las operaciones van de izquierda a derecha, sin prioridad: `r(2+3*4)` da 20.
- Las divisiones descartan los decimales: `r(10/3)` da 3.
- Límites: 100 dados por tirada, 1.000 caras, 20 repeticiones y 10 tiradas por mensaje.
- Se puede limitar a ciertos canales desde la app de escritorio, en **B.E.L.L → Eventos**. En otros canales el bot no tira y responde con un aviso que nombra los canales permitidos; el aviso se borra solo a los 10 segundos. Ver [Canal asignado](/canal-asignado).
