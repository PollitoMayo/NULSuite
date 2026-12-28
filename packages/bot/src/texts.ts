/** Renders the trailing "último turno" / "N turnos restantes" clause used by
 *  the confusion lines. `turns` is the current counter at check time (i.e.,
 *  includes this turn). 1 means "this is the last turn — expires at EOT". */
function confusedTurnsTag(turns: number): string {
  if (turns <= 0) return "";
  if (turns === 1) return " Último turno de confusión.";
  return ` Restan ${turns} turnos de confusión.`;
}

/** Menciones de canal unidas en español: "#a", "#a o #b", "#a, #b o #c". */
function channelList(channelIds: string[]): string {
  const m = channelIds.map((id) => `<#${id}>`);
  return m.length > 1 ? `${m.slice(0, -1).join(", ")} o ${m[m.length - 1]}` : m[0] ?? "";
}

/** "28/12/26 14:05" en hora de Chile, independiente del TZ del contenedor. */
function formatTxDate(date: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("es-CL", {
      timeZone: "America/Santiago",
      day: "2-digit", month: "2-digit", year: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(date).map((p) => [p.type, p.value]),
  );
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

/**
 * Centralised Spanish user-facing text for the Discord bot.
 *
 * All strings the bot sends to Discord (replies, embeds, modal labels,
 * button labels, condition/narrative lines) live here. Call sites import `T`
 * and reach into the nested namespaces. Templated strings are exposed as
 * arrow functions that take the dynamic bits as arguments — this keeps
 * TypeScript signatures explicit at the call site.
 *
 * Structural constants that double as parser anchors (field names, prefixes,
 * regexes) stay in `battle/constants.ts`; this module is strictly for
 * *human-facing text*.
 */

export const T = {
  battle: {
    // ----- Generic ephemeral error / ack replies -----
    errors: {
      invalidChannel:           "Canal inválido.",
      invalidChannelForStart:   "Canal inválido para iniciar batalla.",
      invalidButton:            "Botón inválido.",
      invalidSelection:         "Selección inválida.",
      battleInactive:           "Batalla inactiva.",
      battleAlreadyStarted:     "La batalla ya comenzó.",
      battleNotRegistered:      "Batalla no registrada en la DB.",
      battleNotRegisteredHint:  "Batalla no registrada en la DB. Iniciar una nueva con `/batalla`.",
      noPendingAction:          "No hay acción de turno pendiente. Presionar **Atacar** de nuevo.",
      cannotRebuildAction:      "Error al recomponer la acción. Reintentar.",
      actionNotFound:           "Acción no encontrada.",
      actionAlreadyPublished:   "Acción ya publicada.",
      notYourTurn:              "Fuera de turno.",
      onlyActiveCanPost:        "Solo el jugador activo puede postear.",
      moveNotFound:             "Movimiento no encontrado.",
      cannotLoadAttacker:       "Error al cargar datos del atacante.",
      characterNotFound:        "Personaje no encontrado.",
      noCharactersAvailable:    "No hay personajes disponibles.",
      battleMessageNotFound:    "Mensaje de batalla no encontrado.",
      needTwoParticipants:      "Se requieren al menos 2 participantes para comenzar.",
      notYourTurnNamed:         (name: string) => `Turno activo: **${name}**.`,
      cannotLoadParticipant:    (name: string) => `Error al cargar datos de **${name}**.`,
      noMovesAssigned:          (superName: string) => `**${superName}** no tiene movimientos asignados.`,
      noValidMovesInSheet:      (superName: string) => `**${superName}** no tiene movimientos válidos en la hoja.`,
    },

    // ----- Battle setup / join flow -----
    setup: {
      modalTitle:        "Nombrar los bandos",
      modalLabelSideA:   "Nombre del Bando A",
      modalLabelSideB:   "Nombre del Bando B",
      modalPlaceholderA: "p. ej. Rojos",
      modalPlaceholderB: "p. ej. Azules",
      startButtonLabel:  "Comenzar",
      battleStarted:    (labelA: string, labelB: string) =>
        `⚔️ **Batalla iniciada** — **${labelA}** vs **${labelB}**. Esperando participantes.`,
      postCreated:      (labelA: string, labelB: string) =>
        `Post de batalla creado — **${labelA}** vs **${labelB}**.`,
      chooseCharacter:            (sideLabel: string) => `Selecciona personaje para **${sideLabel}**:`,
      characterPickerPlaceholder: (sideLabel: string) => `Selecciona personaje de ${sideLabel}`,
      joined:   (name: string, sideLabel: string, maxHp: number) =>
        `Unión completada: **${name}** en **${sideLabel}** (${maxHp}/${maxHp} HP).`,
      movedSide:  (name: string, oldLabel: string, newLabel: string) =>
        `Participante movido: **${name}** — de **${oldLabel}** a **${newLabel}**.`,
      leftSide:   (name: string, sideLabel: string) =>
        `Participante retirado: **${name}** de **${sideLabel}**.`,
      battleInProgress: (labelA: string, labelB: string) =>
        `⚔️ **Batalla en curso** — **${labelA}** vs **${labelB}**`,
      initiativesReady: (orderedList: string) => `🎲 **Iniciativas listas:**\n${orderedList}`,
    },

    // ----- Turn flow / initiative -----
    flow: {
      turnHeaderWithRound: (round: number, userId: string, name: string, activeMarker: string) =>
        `▶️ **Ronda ${round}** — turno de <@${userId}> **${name}** ${activeMarker}`,
      turnHeader: (userId: string, name: string, activeMarker: string) =>
        `▶️ Turno de <@${userId}> **${name}** ${activeMarker}`,
      initialTurnHeader: (userId: string, name: string, activeMarker: string) =>
        `▶️ **Ronda 1** — turno de <@${userId}> **${name}** ${activeMarker}`,
      initiativeTie: (value: number, rerolls: string) => `Empate en **${value}** → ${rerolls}`,
      escaped: (userId: string, name: string) =>
        `🏃 <@${userId}> **${name}** escapa del campo de batalla.`,
    },

    // ----- Attack flow -----
    attack: {
      attackButtonLabel:     "Atacar",
      escapeButtonLabel:     "Escapar",
      postButtonLabel:       "Postear",
      infoButtonLabel:       "Información",
      infoUnavailable:       "Sin información disponible para esta acción.",
      movePickerPlaceholder: "Selecciona movimiento",
      movePickerPrompt:      (superName: string) => `Selecciona movimiento de **${superName}**:`,
      processingAttack:      "Procesando ataque…",
      rpHint:                "_Escribe el RP en el canal. Pulsar **Postear** para aplicar el ataque y pasar el turno._",
      statReceived: (name: string, statLabel: string) => `**${name}** ha recibido ${statLabel}.`,
      conditionApplied: (name: string, label: string, shortCode: string | undefined) =>
        shortCode ? `**${name}** ha sido ${label} (${shortCode}).` : `**${name}** ha sido ${label}.`,
      statusCooldownBlock: (name: string, label: string, turnsLeft: number) =>
        `🛡️ **${name}** es inmune a ${label} — cooldown de estado activo (${turnsLeft} turno${turnsLeft === 1 ? "" : "s"} restante${turnsLeft === 1 ? "" : "s"}).`,
      // Narrative composition
      cannotAct: (name: string, reason: string) =>
        `🚫 **${name}** no puede actuar este turno (${reason}).`,
      noValidTarget: (casterName: string, moveName: string) =>
        `**${casterName}** ha usado **${moveName}** pero no hay objetivo válido.`,
      moveUsedAgainst: (casterName: string, moveName: string, targetName: string) =>
        `**${casterName}** ha usado **${moveName}** contra **${targetName}**.`,
      immuneToMove: (targetName: string) =>
        `🛡️ **${targetName}** es inmune al ataque — no tiene efecto.`,
      immuneNoDamage: (targetName: string) =>
        `**${targetName}** es inmune al ataque — no recibe daño.`,
      failedAttack: "No ha podido atacar.",
      hitLabels: {
        crit:   "Acierto Crítico",
        hit:    "Acierto",
        nat1:   "Fallo (Natural 1)",
        miss:   "Fallo",
      },
      hitLine: (total: number, breakdown: string, hitLabel: string) =>
        `🎯 HIT ${total}${breakdown} | ${hitLabel}`,
      damageInflict: (preDmg: number, terms: string, critTag: string) =>
        `⚔️ Inflige **${preDmg}** daño (${terms})${critTag}.`,
      damageTaken: (targetName: string, finalDmg: number, preDmg: number, defLabel: string, defMod: number) =>
        `**${targetName}** recibe **${finalDmg}** de daño (${preDmg} − ${defLabel} ${defMod}).`,
      damageTermStab:    "STAB",
      damageTermEffect:  "Efectividad",
    },

    // ----- Compact per-event summary lines (public channel post) -----
    // Full detail is captured in the per-event messages above and shown via
    // the "Información" button on the posted summary.
    summary: {
      cured:            (name: string, labelText: string) => `✨ **${name}** se cura de ${labelText}.`,
      cannotAct:        (name: string, reason: string) => `🚫 **${name}** no actúa este turno (${reason}).`,
      hpLost:           (name: string, dmg: number, labelText: string) => `💥 **${name}** pierde ${dmg} HP por ${labelText}.`,
      selfHit:          (name: string, dmg: number) => `💢 **${name}** se golpea (${dmg} HP) por confusión.`,
      hit:              (casterName: string, dmg: number, targetName: string, moveName: string) =>
        `⚔️ **${casterName}** hace ${dmg} de daño a **${targetName}** con **${moveName}**.`,
      crit:             (casterName: string, dmg: number, targetName: string, moveName: string) =>
        `💥 **${casterName}** acierta un crítico y hace ${dmg} de daño a **${targetName}** con **${moveName}**.`,
      miss:             (casterName: string, targetName: string, moveName: string) =>
        `🎯 **${casterName}** falla **${moveName}** contra **${targetName}**.`,
      noTarget:         (casterName: string, moveName: string) =>
        `**${casterName}** usa **${moveName}**, sin objetivo válido.`,
      typeImmune:       (casterName: string, targetName: string, moveName: string) =>
        `🛡️ **${targetName}** es inmune a **${moveName}** de **${casterName}**.`,
      noDamageMove:     (casterName: string, targetName: string, moveName: string) =>
        `**${casterName}** usa **${moveName}** contra **${targetName}**.`,
      targetDefeated:   (targetName: string) => `☠️ **${targetName}** queda debilitado.`,
      conditionNow:     (name: string, labelText: string) => `🌀 **${name}** se encuentra ${labelText}.`,
      statChange:       (name: string, statLabel: string) => `📊 **${name}**: ${statLabel}.`,
      cooldownImmune:   (name: string, labelText: string) => `🛡️ **${name}** es inmune a ${labelText} (cooldown).`,
      volatileFull:     (name: string, labelText: string) => `⛔ **${name}** no recibe ${labelText} (2 volátiles activos).`,
      weatherChange:    (labelText: string) => `🌪️ Clima: **${labelText}**.`,
      terrainChange:    (labelText: string) => `🌿 Terreno: **${labelText}**.`,
      confusedEnds:     (name: string) => `💢 **${name}** se recupera de la confusión.`,
    },

    // ----- Status effect / condition messages (status at turn start + end) -----
    conditions: {
      // Shared "damage line" format used by BRN/PSN/FRB. When the raw roll fell
      // below the status-damage floor (2), appends "→ mínimo 2" so the accounting
      // (roll vs. HP lost) adds up for the reader.
      damageLine: (name: string, labelText: string, dmg: number, dice: string, rawRoll: number) => {
        const floorNote = dmg > rawRoll ? ` → mínimo ${dmg}` : "";
        return `⚠️ **${name}** está ${labelText}. Daño: 🎲 ${dice} [${rawRoll}]${floorNote}. Pierde ${dmg} HP.`;
      },
      // Shared situational-save success/fail format (1d10).
      situationalSuccess: (name: string, labelText: string, roll: number, target: number, actEffect: string) =>
        `**${name}** está ${labelText}. Save: 🎲 [${roll}] ≥ ${target}. **Éxito** — ${actEffect}.`,
      situationalFail: (name: string, labelText: string, roll: number, target: number, failEffect: string) =>
        `**${name}** está ${labelText}. Save: 🎲 [${roll}] < ${target}. **Fallo** — ${failEffect}.`,
      // Salvation-save (1d20 ≥ 15) success/fail format.
      salvationSuccess: (name: string, labelText: string, roll: number, target: number, actEffect: string) =>
        `🛡️ **${name}** intenta curarse de ${labelText}. Save: 🎲 1d20 [${roll}] ≥ ${target}. **Éxito** — ${actEffect}.`,
      salvationFail: (name: string, labelText: string, roll: number, target: number, failEffect: string) =>
        `🛡️ **${name}** intenta curarse de ${labelText}. Save: 🎲 1d20 [${roll}] < ${target}. **Fallo** — ${failEffect}.`,
      // Act / fail effect fragments passed into the save-line formatters.
      cureNoDamage:      "se cura y no recibe daño",
      cureCanAct:        "se cura y puede actuar",
      thawAndAct:        "se descongela y puede actuar",
      wakeAndAct:        "despierta y puede actuar",
      canAct:            "puede actuar",
      cannotActTurn:     "no puede actuar este turno",
      stayFrozen:        "sigue congelado, no puede actuar este turno",
      staySleeping:      "sigue dormido, no puede actuar este turno",
      resistsSleep:      "resiste el sueño",
      stillAffected:     (labelText: string) => `sigue ${labelText}`,
      stillWith:         (labelText: string) => `sigue con ${labelText}`,
      recoveredFrom:     (labelText: string) => `se ha recuperado de ${labelText}`,
      // Special lines
      sleepyFellAsleep: (name: string, sleepyLabel: string, sleepLabel: string, roll: number) =>
        `**${name}** está ${sleepyLabel}. Save: 🎲 [${roll}] < 6. **Fallo** — se ha dormido (${sleepLabel}).`,
      cursedDamage: (name: string, labelText: string, rawRoll: number, dmg: number) => {
        const floorNote = dmg > rawRoll ? ` → mínimo ${dmg}` : "";
        return `🪦 **${name}** está ${labelText}. Daño: 🎲 1d12 [${rawRoll}]${floorNote}. Pierde ${dmg} HP.`;
      },
      flinchedLose: (name: string, labelText: string) =>
        `**${name}** está ${labelText} — pierde el turno. Se recupera al final del turno.`,
      confusedSelfHit: (name: string, saveRoll: number, rawDmg: number, dmg: number, turnsLeft: number) => {
        const floorNote = dmg > rawDmg ? ` → mínimo ${dmg}` : "";
        const leftNote  = confusedTurnsTag(turnsLeft);
        return `💢 **${name}** está confuso. Save: 🎲 1d10 [${saveRoll}] ≤ 3 — se golpea a sí mismo: 🎲 1d4 [${rawDmg}]${floorNote}. Pierde ${dmg} HP y pierde el turno.${leftNote}`;
      },
      confusedResists: (name: string, saveRoll: number, turnsLeft: number) =>
        `💢 **${name}** está confuso. Save: 🎲 1d10 [${saveRoll}] > 3 — mantiene el control y puede actuar.${confusedTurnsTag(turnsLeft)}`,
      confusedExpires: (name: string) => `💢 **${name}** se recupera de la confusión.`,
      confusedDurationTag: (turns: number) => ` por ${turns} turno${turns === 1 ? "" : "s"}`,
      infatuationBlock: (name: string, saveRoll: number) =>
        `💕 **${name}** está enamorado. Save: 🎲 1d10 [${saveRoll}] ≤ 3 — no actúa este turno.`,
      infatuationResists: (name: string, saveRoll: number) =>
        `💕 **${name}** está enamorado. Save: 🎲 1d10 [${saveRoll}] > 3 — logra actuar.`,
      volatileStackFull: (name: string, labelText: string) =>
        `⛔ **${name}** no puede recibir ${labelText} — ya tiene 2 efectos volátiles activos.`,
      frozenGraceTurn: (name: string, labelText: string) =>
        `🧊 **${name}** está ${labelText} — primer turno, no puede actuar.`,
      sleepGraceTurn: (name: string, labelText: string) =>
        `💤 **${name}** está ${labelText} — primer turno, no puede actuar.`,
      toxEotDamage: (name: string, labelText: string, n: number, rawRoll: number, dmg: number) => {
        const floorNote = dmg > rawRoll ? ` → mínimo ${dmg}` : "";
        return `⚠️ **${name}** está ${labelText}. Daño de fin de turno: 🎲 ${n}d4 [${rawRoll}]${floorNote}. Pierde ${dmg} HP.`;
      },
    },

    // ----- Weather / terrain / field -----
    field: {
      weatherDamage: (name: string, weatherLabel: string, dmg: number) =>
        `⚠️ 🌪️ **${weatherLabel}**: **${name}** pierde ${dmg} HP (¹⁄₁₆ HP máx).`,
      terrainHeal: (name: string, terrainLabel: string, heal: number) =>
        `🌿 **${terrainLabel}**: **${name}** recupera ${heal} HP.`,
      weatherChange: (weatherLabel: string) => `🌪️ El clima cambia a **${weatherLabel}**.`,
      terrainChange: (terrainLabel: string) => `🌿 El terreno cambia a **${terrainLabel}**.`,
    },

    // ----- Ability triggers -----
    ability: {
      activated: (abilityName: string, casterName: string) =>
        `⚡ Se activa la habilidad **${abilityName}** de **${casterName}**.`,
      receivesOne: (names: string, list: string) => `${names} recibe: ${list}`,
      receivesMany: (names: string, list: string) => `${names} reciben: ${list}`,
    },

    // ----- Battle end -----
    end: {
      winner:  (sideLabel: string) => `🏆 **${sideLabel}** gana la batalla.`,
      draw:    "🤝 Empate — ningún lado queda en pie.",
      finishedTag: "_La batalla ha terminado._",
      manuallyFinished: (labelA: string, labelB: string, userId: string) =>
        `🛑 Batalla **${labelA}** vs **${labelB}** finalizada manualmente por <@${userId}>.`,
      alreadyFinished: "La batalla ya estaba finalizada.",
      finished:         "Batalla finalizada.",
      channelOnlyForEnd: "Solo se puede finalizar una batalla desde un canal de texto o hilo.",
      messageNotABattle: "Ese mensaje no corresponde a una batalla registrada.",
    },
  },

  // ----- Slash command metadata (descriptions, labels) -----
  events: {
    /** Anuncio cuando alguien se va del servidor (evento "despedida"). */
    farewell: (name: string) =>
      `# Héroe caído 🌙\nLa ciudad llora a los que parten, y **${name}** nos ha dejado 🪦`,
    /** Anuncio cuando expulsan a alguien del servidor (evento "expulsion"). */
    kick: (name: string) =>
      `# Héroe desterrado 🚪\nLas puertas de la ciudad se cierran tras **${name}**, te irá mejor en el bote ⚔️`,
    /** Anuncio cuando banean a alguien del servidor (evento "baneo"). */
    ban: (name: string) =>
      `# Héroe proscrito ⛓️\n**${name}** ha sido vetado de la ciudad, y su nombre no volverá a cruzar sus muros 🔨`,
  },
  commands: {
    /** El comando está restringido a otro canal desde el panel. */
    wrongChannelTitle:
      "# ❌ E.R.R.O.R\n" +
      "-# Acción denegada. Intentaste realizar una acción en un lugar indebido.",
    /** "en #a", "en #a o #b", "en #a, #b o #c". */
    wrongChannel: (channelIds: string[]) =>
      `Este comando solo funciona en ${channelList(channelIds)}\n¡Sigue el protocolo, héroe! 🌙`,
    /** Pie de los avisos que se borran solos. `when` es una marca de tiempo
     *  relativa de Discord (`<t:…:R>`), que ya se lee "en 10 segundos". */
    selfDestruct: (when: string) => `-# Este mensaje se autodestruirá ${when}`,
    /** Tirada de dados escrita fuera de sus canales asignados. */
    wrongChannelDice: (channelIds: string[]) =>
      `Las tiradas de dados solo funcionan en ${channelList(channelIds)}\n¡Sigue el protocolo, héroe! 🌙`,
    batalla: {
      description:  "Inicia una batalla en este canal eligiendo el nombre de cada bando",
      channelOnly:  "Este comando solo puede usarse en un canal de texto o hilo del servidor.",
    },
    battleEnd: {
      name: "Finalizar batalla",
    },
  },

  // ----- Economy (unbelievaboat-style commands) -----
  // Mirror of battle.*: all user-facing text that economy commands send to
  // Discord lives here. Templated SUCCESS/FAIL lines of WORK/CRIME are *not*
  // here — those are per-guild DB rows in `economy_command_texts`.
  economy: {
    common: {
      guildOnly:       "Este comando solo funciona en un servidor.",
      guildOnlyShort:  "Solo funciona en un servidor.",
      balanceFooter:   (money: number) => `Balance: ${money} monedas`,
      /** /chambear y /crimen bloqueados por tener demasiado dinero. */
      tooRichTitle:
        "# ⚠️ Alto ahí héroe\n" +
        "-# Esta es una intervención de parte de tu asistente favorita",
      tooRich:         (money: number) =>
        `Los comandos \`/chambear\` y \`/crimen\` son para aquellos más necesitados, y tu cuenta bancaria acumula **🪙 ${money.toLocaleString("es-CL")}**. No puedes continuar haciendo uso de estos beneficios!\n\n` +
        "🌙 Sin embargo, todavía puedes seguir amasando tu fortuna con las recompensas normales de actividades y eventos.\n\n" +
        "-# Aunque sería bueno que ayudaras con la economía antes de que haya inflación gracias a ti.\n\n" +
        "🛒 ¡Gasta en la tienda de la ciudad para volver a ocupar este beneficio!"
    },
    chambear: {
      description:          "Chambea y gana monedas",
      cooldown:             (dueUnix: number) => `Aún estás cansado. Vuelve <t:${dueUnix}:R>.`,
      reminderCmd:          "/chambear",
      reminderAvailableNow: "Ya puedes usar `/chambear` ahora mismo.",
      reminderPromise:      (dueUnix: number) =>
        `Te enviaré un mensaje de recordatorio <t:${dueUnix}:R> para que puedas volver a usar \`/chambear\`.`,
    },
    crimen: {
      description:          "Comete un crimen y arriésgate a ganar (o perder) monedas",
      cooldown:             (dueUnix: number) => `Las aguas aún están agitadas. Vuelve <t:${dueUnix}:R>.`,
      reminderCmd:          "/crimen",
      reminderAvailableNow: "Ya puedes usar `/crimen` ahora mismo.",
      reminderPromise:      (dueUnix: number) =>
        `Te enviaré un mensaje de recordatorio <t:${dueUnix}:R> para que puedas volver a usar \`/crimen\`.`,
    },
    billetera: {
      description:  "Muestra tu dinero",
      header:
        "# 🏦 Consulta de estado de cuenta\n" +
        "-# 🔎 Tu asistente B.E.L.L está revisando tus transacciones bancarias.",
      balance:      (money: number) => `💰 Saldo actual: **🪙 ${money.toLocaleString("es-CL")}**`,
      lastTx:       (date: Date) => `-# 🧾 Última transacción con fecha ${formatTxDate(date)}`,
      noTx:         "-# 🧾 Aún no tienes transacciones registradas.",
      rank:         (n: number) => {
        const icon = n === 1 ? "🥇" : n === 2 ? "🥈" : n === 3 ? "🥉" : "📊";
        return `${icon} Tu estado actual te deja en el puesto **#${n}** del ranking.`;
      },
      unranked:     "📊 Tu estado actual aún no te deja en el ranking.",
    },
    comprar: {
      description:         "Compra un item de la tienda",
      optionItemDesc:      "Item que quieres comprar",
      optionQuantityDesc:  "Cantidad a comprar (por defecto, 1)",
    },
    usar: {
      description:    "Usa un item de tu inventario",
      optionItemDesc: "Item que quieres usar",
      notOwned:       "No tienes ese item en tu inventario.",
      itemGone:       "Ese item ya no existe.",
      receiptTitle:   "# 🧾 Comprobante de Uso\n" +
        "-# Copia este link para cuando administración te solicite el recibo",
      used:           (emoji: string, name: string, quantity: number) =>
        `**Items usados:** ${emoji} ${name} x${quantity}`,
      remaining:      (name: string, remaining: number) =>
        remaining > 0
          ? `-# Todavía te quedan **${remaining} unidades** de **${name}**`
          : `-# Te quedaste sin más **${name}**`,
    },
    tienda: {
      description:     "Muestra los items disponibles para comprar",
      header:          "### 🛒 Tienda\nHaz clic en un botón para comprar un item al instante.",
      empty:           "La tienda está vacía por ahora.",
      pageFooter:      (page: number, total: number) => `Página ${page}/${total}`,
      itemLine:        (emoji: string, name: string, description: string) =>
        `${emoji}  **${name}**\n-# (x1) ${description || "Sin descripción"}`,
      priceLabel:      (price: number) => price.toLocaleString("es-CL"),
      invalidButton:   "Botón inválido.",
      itemGone:        "Ese item ya no existe.",
      insufficientTitle: "# ❌ E.R.R.O.R\n" +
        "-# Se reporta que el usuario no tiene fondos suficientes para esta compra.",
      insufficient:    (need: number, have: number) =>
        `Esta compra cuesta **🪙 ${need.toLocaleString("es-CL")}**, pero actualmente solo tienes **🪙 ${have.toLocaleString("es-CL")}**. ¡Vuelve cuando tengas el dinero suficiente!`,
      receiptTitle:    "# 🧾 Comprobante de Compra\n" +
        "-# Estos ítems se añaden automáticamente a tu inventario. Puedes usarlos con el comando `/usar`",
      receiptLine:     (emoji: string, name: string, quantity: number) =>
        `${emoji} ${name} x ${quantity}`,
      receiptTotal:    (total: number) => `**Total: 🪙 ${total.toLocaleString("es-CL")}**`,
      receiptThanks:   "-# ¡Gracias por aportar a la economía, héroe!",
    },
    inventario: {
      description:   "Muestra tu inventario",
      header:        (username: string) =>
        `### 🎒 Inventario de ${username}\nHaz clic en un botón para usar un item al instante.`,
      empty:         "Tu inventario está vacío. Visita la tienda con `/tienda`.",
      pageFooter:    (page: number, total: number) => `Página ${page}/${total}`,
      itemLine:      (emoji: string, name: string, quantity: number, description: string) =>
        `${emoji}  **${name}** × ${quantity}\n-# (x1) ${description || "Sin descripción"}`,
      useButton:     "Usar",
      invalidButton: "Botón inválido.",
      notOwned:      "Ya no tienes ese item en tu inventario.",
    },
    recompensa: {
      description:        "Entrega dinero o un item a un usuario (solo moderadores)",
      optionUserDesc:     "Usuario que recibirá la recompensa",
      optionMoneyDesc:    "Cantidad de dinero a entregar",
      optionItemDesc:     "Item a entregar",
      optionQuantityDesc: "Cantidad del item (por defecto, 1)",
      noPermission:       "No tienes permiso para entregar recompensas.",
      botCantReceive:     "Los bots no pueden recibir recompensas.",
      itemGone:           "Ese item ya no existe.",
      nothingToGrant:     "Debes especificar `dinero` o `item` (al menos uno).",
      title:              (target: string) => `🎁 Recompensa para ${target}`,
      moneyLine:          (money: number) => `🪙 **${money.toLocaleString("es-CL")}** monedas`,
      itemLine:           (emoji: string, name: string, quantity: number) =>
        `${emoji} **${name}** × ${quantity}`,
      footer:             (deliverer: string) => `Entregada por ${deliverer}`,
    },
    ranking: {
      description:  "Muestra el ranking de usuarios por dinero",
      header:       "# 📺 Ranking en Vivo\n-# Según últimas encuestas de NDN.",
      line:         (rank: number, username: string, money: number, isViewer = false) => {
        // The number stays outside the bold so Discord still renders a list item.
        const entry = `${username} • 🪙 ${money.toLocaleString("es-CL")}`;
        return `${rank}. ${isViewer ? `**${entry}**` : entry}`;
      },
      topMessage:   (rank: number) =>
        `Te encuentras en el número ${rank} del ranking, ¡Mañana saldrás en una entrevista exclusiva en NDN, héroe!`,
      invalidPage:  "Página inválida.",
      noMoreUsers:  "Ya no hay usuarios con monedas.",
      emptyGuild:   "Aún no hay nadie con monedas en este servidor.",
    },
    reminders: {
      buttonLabel:   "Recuérdamelo",
      /** DM que llega cuando vence el cooldown. `hour` es la hora en Chile
       *  (0-23) y decide el saludo y el ícono de la ciudad. */
      /** `channelIds`: canales asignados al comando en el servidor del
       *  recordatorio; si hay, se nombran para que sepa dónde usarlo. */
      dm:            (command: string, hour: number, channelIds: string[] = []) => {
        const [greeting, city] =
          hour >= 6 && hour < 12  ? ["# Buenos días",   "🏙️"] :
          hour >= 12 && hour < 20 ? ["# Buenas tardes", "🌆"] :
                                    ["# Buenas noches", "🌃"];
        return `${greeting} héroe 🌙!\n` +
          `⏰ Según la hora de tu solicitud, ¡Ya puedes volver a utilizar \`/${command}\`!\n` +
          (channelIds.length ? "Recuerda utilizarlo en su canal correspondiente: \n" : "") +
          (channelIds.length ? `${channelList(channelIds)}\n` : "") +
          `-# — La ciudad del olvido te espera ${city}`;
      },
      registeredTitle:
        "# ⏰ Solicitud de recordatorio\n" +
        "-# Se ha recibido tu solicitud. Esta acción es irreversible.",
      invalidButton: "Botón inválido.",
      notYours:      "Este botón no es para ti.",
      noAccount:     "No tienes cuenta en la economía aún.",
    },
  },
} as const;
