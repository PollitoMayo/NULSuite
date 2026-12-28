# 🎁 /recompensa

<CommandHeader name="recompensa" />

Entrega dinero, un item o ambas cosas a un usuario.

<Preview name="recompensa" />

## Cómo se usa

`/recompensa usuario: @Luna dinero: 500 item: Poción cantidad: 2`

<CommandOptions name="recompensa" />

Hay que indicar `dinero` o `item`, al menos uno.

## Detalles

- La autorización no depende de los roles de Discord. Los moderadores se definen por su ID en la variable `BOT_ADMIN_IDS` del bot; si está vacía, nadie puede usarlo.
- El dinero se crea en el momento: no se descuenta de quien lo entrega.
