# ⚔️ /batalla

<CommandHeader name="batalla" />

Inicia una batalla por turnos entre dos bandos. El bot lleva la iniciativa, las tiradas, el daño y los estados.

<Preview name="batalla" />

## 1. Nombrar los bandos

Escribe `/batalla`. Se abre una ventana para poner nombre a cada bando, de hasta 24 letras. Si los dejas vacíos se llaman **Lado A** y **Lado B**.

## 2. Unirse

Pulsa el botón de tu bando y elige un personaje.

- Para cambiar de bando, pulsa el otro botón y elige el mismo personaje.
- Para salir, repite el mismo bando y el mismo personaje.

## 3. Comenzar

Con al menos 2 participantes, pulsa **Comenzar**. El bot tira 1d20 más la velocidad de cada personaje y ordena los turnos. Los empates se repiten solos.

## 4. Jugar tu turno

1. Pulsa **Atacar** y elige un movimiento. El bot tira los dados y te muestra el resultado solo a ti.
2. Escribe tu rol en el canal.
3. Pulsa **Postear** para aplicar el ataque y pasar el turno.

Después, el botón **Información** muestra las tiradas completas.

- El objetivo se elige solo: el rival activo con la iniciativa más alta.
- Las tiradas quedan fijas. Volver a pulsar **Atacar** no las repite.
- Aciertas si 1d20 más tu modificador llega a 10. Un 1 natural siempre falla y un 20 natural siempre acierta.
- Es crítico, con daño doble, si sacas un 20 natural o si el total da exactamente 20.
- **Escapar** te retira de la batalla y pasa el turno.

## 5. Final

La batalla termina cuando un bando se queda sin personajes activos.

Para cerrarla antes, usa [Finalizar batalla](./finalizar-batalla).
