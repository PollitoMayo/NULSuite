/** Default /info pool shipped with the bot. Used both as the seed inserted by
 *  `pnpm db:seed:info` and as the in-memory fallback the bot uses when a
 *  guild's DB pool is empty. Discord markdown and line breaks are preserved
 *  verbatim. */
export const DEFAULT_INFO_TEXTS: readonly string[] = [
  `**Cargando... Cargando...** *¡Hola Héroe!*

¡Soy B.E.L.L.! La mejor asistente digital de NUL

Hoy el clima esta: **TERRIBLE INFESTACIÓN DE PLANTAS**
Con una agradable subida de temperatura por las tardes de: **NO SALGAN NO SALG-**

De ocupar mi asistencia, no me contactes de nuevo héroe.

*Dejaste a Lady Moo cuando ella nunca te soltó.*`,

  `**HOLA HÉROE**. Conectaste a la red de B.E.L.L. la única e indiscutible IA de la ciudad del olvido que nunca olvidarías. ¡En este momento no te quiero atender! **¡HASTA LA PRÓXIMA HÉROE!**`,

  `Error de carga. B.E.L.L. no esta disponible ahora mismo para ti héroe.

Deje un mensaje después del siguiente tono: *PIIIIIIIIIIIIIIP*.`,

  `**Activaste la función BRAINROT de B.E.L.L.**

Que skibidi de tu parte tralalero llamarme ahora mismo. Chat qué dicen, ¿Quieres continuar tu racha de mewing? Basado. Si esta es una emergencia marca 67 seguido de F y te clippeamos tu jugada para el portal de dudas www. Tu sigma duda se rizzeará a la brevedad, pookie. WOMP WOMP.`,
];
