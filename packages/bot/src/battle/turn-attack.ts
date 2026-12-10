import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  MessageFlags,
  StringSelectMenuBuilder,
  StringSelectMenuInteraction,
} from "discord.js";
import {
  Stat, STAT_LABELS, EFFECT_VALUE_LABELS, MOVE_CATEGORY_LABELS,
  type ArchetypeData, type MoveData,
} from "@nul/shared";
import {
  HIT_THRESHOLD, MIN_DAMAGE, STAB_BONUS, CRIT_MULTIPLIER,
  STAT_MODIFIER_MIN, STAT_MODIFIER_MAX,
  TURN_ATTACK_BUTTON_PREFIX, TURN_MOVE_SELECT_PREFIX, TURN_POST_BUTTON_PREFIX,
} from "./constants.js";
import { rollDice } from "./dice.js";
import { typeEffectiveness } from "./type-chart.js";
import {
  loadCharacters, loadMoves, loadArchetypeMap, characterTypes,
} from "./data.js";
import { hasCondition, isConditionToken } from "./participant.js";
import {
  effectiveStat, statFromLabel, categoryDamageStats,
  statBaseFromArchetype, statDeltaFromEffects,
} from "./stats.js";
import {
  runConditionChecks,
  CONDITION_LABELS,
  CONDITION_SHORT_CODES,
} from "./conditions.js";
import { shouldApplyToken } from "./ability-triggers.js";
import { activeContext, advanceTurn } from "./turn.js";
import { isBattleChannel } from "./embed.js";
import { renderBattleEmbed } from "./render.js";
import { maybeEndBattle } from "./battle-end.js";
import {
  clearRecentDamages,
  createTurnAction,
  getBattleById,
  getPendingTurnAction,
  getTurnActionById,
  listParticipants,
  markTurnActionPosted,
  pushDamageReceived,
  setBattleActiveEffect,
  updateParticipantConditions,
  updateParticipantHp,
  updateParticipantStatModifiers,
  updateTurnActionMove,
} from "../db/battles.js";
import type {
  Battle, BattleParticipant, FieldEffect, StatModifiers,
} from "../db/schema.js";
import type { CharacterLite } from "./types.js";

// -------- Turn effect (runtime-only, not persisted) --------

type TurnEffect =
  | { kind: "setHp";            participantId: string; hp: number }
  | { kind: "setConditions";    participantId: string; conditions: string[] }
  | { kind: "setStatModifiers"; participantId: string; stats: StatModifiers }
  | { kind: "setActiveEffect";  effect: FieldEffect };

// -------- Pure compute inputs / outputs --------

type AttackDice = {
  hitRoll:    number | null;
  damageRoll: number | null;
  ccRolls:    Record<string, number[]>;
};

type AttackInputs = {
  battle:       Battle;
  caster:       BattleParticipant;
  casterChar:   CharacterLite;
  casterArch:   ArchetypeData | undefined;
  move:         MoveData | null;
  participants: BattleParticipant[];
  chars:        CharacterLite[];
  archetypes:   Map<string, ArchetypeData>;
};

type AttackOutcome = {
  ephemeralContent: string;
  publicMessages:   string[];
  effects:          TurnEffect[];
};

type HitLog = {
  total:   number;
  roll:    number;
  natural: 1 | 20 | "normal";
  hit:     boolean;
  crit:    boolean;
};

type DamageLog = {
  diceLabel:       string;
  diceRolls:       number[];
  atkLabel:        string;
  atkMod:          number;
  stab:            number;
  effectiveness:   number;
  effLabel:        "inmune" | "no efectivo" | "poco eficaz" | "neutral" | "muy eficaz" | "super eficaz";
  immune:          boolean;
  critMult:        number;
  preReductionDmg: number;
  defLabel:        string;
  defMod:          number;
  final:           number;
};

// -------- Button / select helpers --------

function postButtonRow(turnActionId: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${TURN_POST_BUTTON_PREFIX}${turnActionId}`)
      .setLabel("Postear")
      .setStyle(ButtonStyle.Success),
  );
}

/** Legacy ParticipantParsed-shaped view for runConditionChecks. */
function asConditionParticipant(p: BattleParticipant) {
  return {
    side:        p.side,
    userId:      p.userId,
    name:        p.displayName,
    currentHp:   p.hp,
    maxHp:       p.maxHp,
    characterId: p.characterId,
    effects:     p.conditions,
    escaped:     p.status === "ESCAPED",
    raw:         "",
  };
}

// ---------------- Pure compute ----------------

/**
 * Runs the full attack calculation deterministically. When `dice` is provided,
 * reuses those rolls instead of generating new ones; the returned `usedDice`
 * mirrors whatever was actually consumed. The three callers (move-select,
 * idempotent Atacar, Postear) feed back the same stored dice to get identical
 * output every time.
 */
function computeAttackOutcome(
  inputs: AttackInputs,
  dice?:  AttackDice,
): { outcome: AttackOutcome; usedDice: AttackDice; canAct: boolean } {
  const { battle, caster, casterChar, casterArch, move, participants, chars, archetypes } = inputs;

  // ---- Condition checks (uses prerolled.ccRolls if present) ----
  const casterParsed = asConditionParticipant(caster);
  const cc = runConditionChecks(
    casterParsed,
    {
      character: casterChar,
      weather:   battle.activeEffect.weather
        ? { value: battle.activeEffect.weather, turnsLeft: Number.MAX_SAFE_INTEGER }
        : null,
      terrain:   battle.activeEffect.terrain
        ? { value: battle.activeEffect.terrain, turnsLeft: Number.MAX_SAFE_INTEGER }
        : null,
    },
    dice?.ccRolls,
  );

  // ---- Target resolution + hit + damage ----
  let hitRoll:    number | null = null;
  let damageRoll: number | null = null;
  let hitLog:     HitLog    | null = null;
  let damageLog:  DamageLog | null = null;
  let target:     BattleParticipant | null = null;

  if (cc.canAct && move) {
    const enemies = participants
      .filter((p) => p.side !== caster.side && p.status === "ACTIVE" && p.initiative !== null)
      .sort((a, b) => (b.initiative ?? 0) - (a.initiative ?? 0));
    target = enemies[0] ?? null;

    if (target) {
      // Type effectiveness is checked BEFORE the hit roll. An immune defender
      // is treated as an auto-miss — no hit roll, no damage, no secondary
      // effects are applied.
      const targetChar  = chars.find((c) => c.id === target!.characterId);
      const targetTypes = targetChar ? characterTypes(targetChar) : [];
      const eff         = typeEffectiveness(move.type, targetTypes);

      if (eff.immune) {
        damageLog = {
          diceLabel:       "",
          diceRolls:       [],
          atkLabel:        "",
          atkMod:          0,
          stab:            0,
          effectiveness:   0,
          effLabel:        eff.label,
          immune:          true,
          critMult:        1,
          preReductionDmg: 0,
          defLabel:        "",
          defMod:          0,
          final:           0,
        };
      } else {
        hitRoll = dice?.hitRoll ?? rollDice(20).total;
        const hitStat  = statFromLabel(move.hitStat) ?? Stat.SPD;
        const hitMod   = effectiveStat(casterArch, casterParsed.effects, hitStat);
        const hitTotal = hitRoll + hitMod;
        const nat1     = hitRoll === 1;
        const nat20    = hitRoll === 20;
        const hits     = !nat1 && (nat20 || hitTotal >= HIT_THRESHOLD);
        // Crit on natural 20, OR when the modified total lands exactly on 20.
        // Overshooting (21+) with mods does NOT crit — the caster has to hit
        // the 20 precisely.
        const crit     = nat20 || hitTotal === 20;
        hitLog = { total: hitTotal, roll: hitRoll, natural: nat1 ? 1 : nat20 ? 20 : "normal", hit: hits, crit };

        if (hits) {
          const stats = categoryDamageStats(move.category);
          if (stats) {
            const faces       = parseInt(move.damageDice, 10) || 10;
            damageRoll        = dice?.damageRoll ?? rollDice(faces).total;
            const atkMod      = effectiveStat(casterArch, casterParsed.effects, stats.atk);
            const casterTypes = characterTypes(casterChar);
            const stab        = casterTypes.includes(move.type?.toLowerCase()) ? STAB_BONUS : 0;
            const critMult    = crit ? CRIT_MULTIPLIER : 1;
            const preCrit     = damageRoll + atkMod + stab + eff.delta;
            const preRed      = Math.max(0, preCrit) * critMult;
            const targetArch  = targetChar ? archetypes.get(targetChar.archetype.toLowerCase()) : undefined;
            const defMod      = effectiveStat(targetArch, target.conditions, stats.def);
            const finalDmg    = Math.max(MIN_DAMAGE, preRed - defMod);
            damageLog = {
              diceLabel: `1d${faces}`, diceRolls: [damageRoll], atkLabel: STAT_LABELS[stats.atk],
              atkMod, stab, effectiveness: eff.delta, effLabel: eff.label, immune: false,
              critMult, preReductionDmg: preRed, defLabel: STAT_LABELS[stats.def], defMod, final: finalDmg,
            };
          }
        }
      }
    }
  }

  // ---- Build DB effects + public messages ----
  const effects:        TurnEffect[] = [];
  const publicMessages: string[]     = [];

  // Caster CC side-effects
  const casterConditionsAfterCC = applyConditionDiff(
    caster.conditions, cc.toRemove, cc.toAdd, cc.counterUpdates,
  );
  if (!sameArray(casterConditionsAfterCC, caster.conditions)) {
    effects.push({ kind: "setConditions", participantId: caster.id, conditions: casterConditionsAfterCC });
  }
  if (cc.hpDelta !== 0) {
    const hpAfter = Math.max(0, Math.min(caster.maxHp, caster.hp + cc.hpDelta));
    effects.push({ kind: "setHp", participantId: caster.id, hp: hpAfter });
  }

  // Damage + move side effects
  let casterConditionsAfter = casterConditionsAfterCC;
  const casterStatsAfter: StatModifiers = { ...caster.statModifiers };
  const secondaryEffectLines: string[] = [];

  if (cc.canAct && hitLog?.hit && target && move) {
    if (damageLog && !damageLog.immune) {
      const targetHp = Math.max(0, target.hp - damageLog.final);
      effects.push({ kind: "setHp", participantId: target.id, hp: targetHp });
    }

    const targetConditions: string[]      = [...target.conditions];
    const targetStats:      StatModifiers = { ...target.statModifiers };
    for (const ef of move.effects) {
      const subj = (ef.subject ?? "").toUpperCase();
      if (!["TARGET", "ENEMY", "ENEMY_ANY"].includes(subj)) continue;
      if (!shouldApplyToken(ef.category) || !ef.value) continue;
      if (isStatToken(ef.value)) {
        applyStatTokenInPlace(targetStats, ef.value);
        secondaryEffectLines.push(`**${target.displayName}** ha recibido ${statTokenLabel(ef.value)}.`);
      } else if (!targetConditions.some((c) => isConditionToken(c, ef.value))) {
        targetConditions.push(ef.value === "BADLY_POISONED" ? "BADLY_POISONED:1" : ef.value);
        secondaryEffectLines.push(conditionLine(target.displayName, ef.value));
      }
    }
    if (!sameArray(targetConditions, target.conditions)) {
      effects.push({ kind: "setConditions", participantId: target.id, conditions: targetConditions });
    }
    if (!sameStats(targetStats, target.statModifiers)) {
      effects.push({ kind: "setStatModifiers", participantId: target.id, stats: targetStats });
    }

    for (const ef of move.effects) {
      if ((ef.subject ?? "").toUpperCase() !== "SELF") continue;
      if (!shouldApplyToken(ef.category) || !ef.value) continue;
      if (isStatToken(ef.value)) {
        applyStatTokenInPlace(casterStatsAfter, ef.value);
        secondaryEffectLines.push(`**${caster.displayName}** ha recibido ${statTokenLabel(ef.value)}.`);
      } else if (!hasCondition(casterConditionsAfter, ef.value)) {
        casterConditionsAfter = [
          ...casterConditionsAfter,
          ef.value === "BADLY_POISONED" ? "BADLY_POISONED:1" : ef.value,
        ];
        secondaryEffectLines.push(conditionLine(caster.displayName, ef.value));
      }
    }
    if (!sameArray(casterConditionsAfter, casterConditionsAfterCC)) {
      effects.push({ kind: "setConditions", participantId: caster.id, conditions: casterConditionsAfter });
    }
    if (!sameStats(casterStatsAfter, caster.statModifiers)) {
      effects.push({ kind: "setStatModifiers", participantId: caster.id, stats: casterStatsAfter });
    }
  }

  // Weather / terrain setters (only when a move actually fired).
  if (cc.canAct && move) {
    const newEffect: FieldEffect = { ...battle.activeEffect };
    let fieldChanged = false;
    for (const ef of move.effects) {
      if (!ef.value) continue;
      const cat = (ef.category ?? "").toUpperCase();
      if (cat === "WEATHER") { newEffect.weather = ef.value; fieldChanged = true; }
      if (cat === "TERRAIN") { newEffect.terrain = ef.value; fieldChanged = true; }
    }
    if (fieldChanged) {
      effects.push({ kind: "setActiveEffect", effect: newEffect });
      if (newEffect.weather && newEffect.weather !== battle.activeEffect.weather) {
        publicMessages.push(`🌪️ El clima cambia a **${EFFECT_VALUE_LABELS[newEffect.weather] ?? newEffect.weather}**.`);
      }
      if (newEffect.terrain && newEffect.terrain !== battle.activeEffect.terrain) {
        publicMessages.push(`🌿 El terreno cambia a **${EFFECT_VALUE_LABELS[newEffect.terrain] ?? newEffect.terrain}**.`);
      }
    }
  }

  // Narrative — stat line shows the HP AFTER the pending cc damage (not yet
  // persisted) so the player sees the effective HP immediately.
  const narrativeBlock = buildAttackNarrative({
    casterName:     caster.displayName,
    casterStatLine: buildCasterStatLine(caster, casterArch, cc.hpDelta, cc.hpDamages),
    moveName:       move?.name ?? "",
    moveCategoryLabel: MOVE_CATEGORY_LABELS[(move?.category ?? "").toUpperCase()] ?? "efecto",
    target,
    hitLog,
    damageLog,
    canAct:          cc.canAct,
    blockingReason:  cc.blockingReason,
    hasMove:         !!move,
    secondaryEffectLines,
  });
  const ccBlock = cc.messages.join("\n");
  publicMessages.unshift(ccBlock ? `${ccBlock}\n${narrativeBlock}` : narrativeBlock);

  const ephemeralContent = [
    ...publicMessages,
    "",
    "_Escribe tu RP en el canal. Cuando termines, pulsa **Postear** para aplicar el ataque y pasar el turno._",
  ].join("\n");

  return {
    outcome:  { ephemeralContent, publicMessages, effects },
    usedDice: { hitRoll, damageRoll, ccRolls: cc.ccRolls },
    canAct:   cc.canAct,
  };
}

// ---------------- Atacar button ----------------

export async function handleTurnAttackButton(interaction: ButtonInteraction): Promise<void> {
  const channel = interaction.channel;
  if (!isBattleChannel(channel)) {
    await interaction.reply({ content: "Canal inválido.", flags: MessageFlags.Ephemeral });
    return;
  }
  const battleId = interaction.customId.slice(TURN_ATTACK_BUTTON_PREFIX.length);
  const ctx = await activeContext(battleId);
  if (!ctx) {
    await interaction.reply({ content: "Esta batalla ya no está activa.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (ctx.active.userId !== interaction.user.id) {
    await interaction.reply({
      content: `No es tu turno — es turno de **${ctx.active.displayName}**.`,
      flags:   MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const [chars, moves, archetypes] = await Promise.all([
    loadCharacters(), loadMoves(), loadArchetypeMap(),
  ]);
  const caster     = chars.find((c) => c.id === ctx.active.characterId);
  const casterArch = caster ? archetypes.get(caster.archetype.toLowerCase()) : undefined;
  if (!caster) {
    await interaction.editReply({ content: `No pude cargar los datos de **${ctx.active.displayName}**.` });
    return;
  }

  const pending = await getPendingTurnAction(ctx.battle.id, ctx.battle.round, ctx.active.id);

  // ---- Replay path: a turn action already exists for this turn ----
  if (pending) {
    const move = pending.moveId ? moves.get(pending.moveId.toLowerCase()) ?? null : null;
    const { outcome, canAct } = computeAttackOutcome(
      { battle: ctx.battle, caster: ctx.active, casterChar: caster, casterArch, move, participants: ctx.participants, chars, archetypes },
      { hitRoll: pending.hitRoll, damageRoll: pending.damageRoll, ccRolls: pending.ccRolls },
    );
    // Still awaiting move pick + condition rolls allowed the player to act → show picker again.
    if (canAct && !move) {
      await showMovePicker(interaction, ctx.battle.id, caster, moves);
      return;
    }
    // Either frozen/paralyzed/etc. (skip) OR move already picked → show preview + Post.
    await interaction.editReply({
      content:    outcome.ephemeralContent,
      components: [postButtonRow(pending.id)],
    });
    return;
  }

  // ---- Fresh path: first time clicking Atacar this turn ----
  // Run condition checks fresh. These saves (FRZ/PAR/SLP/etc.) decide whether
  // the player can act and are locked in now so they can't retry for better luck.
  const { outcome, usedDice, canAct } = computeAttackOutcome(
    { battle: ctx.battle, caster: ctx.active, casterChar: caster, casterArch, move: null, participants: ctx.participants, chars, archetypes },
  );

  const action = await createTurnAction({
    battleId:      ctx.battle.id,
    roundNumber:   ctx.battle.round,
    participantId: ctx.active.id,
    moveId:        null,
    hitRoll:       null,
    damageRoll:    null,
    ccRolls:       usedDice.ccRolls,
  });

  if (!canAct) {
    await interaction.editReply({
      content:    outcome.ephemeralContent,
      components: [postButtonRow(action.id)],
    });
    return;
  }

  await showMovePicker(interaction, ctx.battle.id, caster, moves);
}

/** Shared helper used by both the fresh and replay paths of Atacar. */
async function showMovePicker(
  interaction: ButtonInteraction,
  battleId:    string,
  caster:      CharacterLite,
  moves:       Map<string, MoveData>,
): Promise<void> {
  const moveIds = caster.moveset.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (moveIds.length === 0) {
    await interaction.editReply({ content: `**${caster.superName}** no tiene movimientos asignados.` });
    return;
  }

  const options = moveIds
    .map((id) => moves.get(id))
    .filter((m): m is MoveData => !!m)
    .slice(0, 25)
    .map((m) => ({ label: m.name.slice(0, 100), value: m.id }));

  if (options.length === 0) {
    await interaction.editReply({ content: `**${caster.superName}** no tiene movimientos válidos en la hoja.` });
    return;
  }

  const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`${TURN_MOVE_SELECT_PREFIX}${battleId}`)
      .setPlaceholder("Elige tu movimiento")
      .addOptions(options),
  );

  await interaction.editReply({
    content:    `Elige el movimiento de **${caster.superName}**:`,
    components: [row],
  });
}

// ---------------- Move select: roll + stash dice ----------------

export async function handleTurnMoveSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  const channel = interaction.channel;
  if (!isBattleChannel(channel)) {
    await interaction.update({ content: "Canal inválido.", components: [] });
    return;
  }
  const battleId = interaction.customId.slice(TURN_MOVE_SELECT_PREFIX.length);
  const ctx = await activeContext(battleId);
  if (!ctx) {
    await interaction.update({ content: "Esta batalla ya no está activa.", components: [] });
    return;
  }
  if (ctx.active.userId !== interaction.user.id) {
    await interaction.update({ content: "Ya no es tu turno.", components: [] });
    return;
  }

  await interaction.update({ content: "Procesando ataque…", components: [] });

  // A turn_action must already exist — it was created when the player clicked Atacar.
  const pending = await getPendingTurnAction(ctx.battle.id, ctx.battle.round, ctx.active.id);
  if (!pending) {
    await interaction.editReply({ content: "No hay una acción de turno pendiente. Vuelve a presionar **Atacar**." });
    return;
  }

  const moveId = interaction.values[0];
  const [chars, moves, archetypes] = await Promise.all([
    loadCharacters(), loadMoves(), loadArchetypeMap(),
  ]);
  const caster     = chars.find((c) => c.id === ctx.active.characterId);
  const casterArch = caster ? archetypes.get(caster.archetype.toLowerCase()) : undefined;
  const move       = moves.get(moveId.toLowerCase());

  if (!caster) { await interaction.editReply({ content: "No pude cargar los datos del atacante." }); return; }
  if (!move)   { await interaction.editReply({ content: "Movimiento no encontrado." });             return; }

  // Replay ccRolls stored from Atacar; roll fresh hit/damage if not yet set.
  const inputs = { battle: ctx.battle, caster: ctx.active, casterChar: caster, casterArch, move, participants: ctx.participants, chars, archetypes };
  const { outcome, usedDice } = computeAttackOutcome(inputs, {
    hitRoll:    pending.hitRoll,
    damageRoll: pending.damageRoll,
    ccRolls:    pending.ccRolls,
  });

  // Persist the move + attack rolls (idempotent: if moveId was already set,
  // same rolls come back from `pending.*` so this is a no-op write).
  await updateTurnActionMove(pending.id, move.id, usedDice.hitRoll, usedDice.damageRoll);

  await interaction.editReply({
    content:    outcome.ephemeralContent,
    components: [postButtonRow(pending.id)],
  });
}

// ---------------- Post button: replay + apply ----------------

export async function handleTurnPostButton(interaction: ButtonInteraction): Promise<void> {
  const channel = interaction.channel;
  if (!isBattleChannel(channel)) {
    await interaction.reply({ content: "Canal inválido.", flags: MessageFlags.Ephemeral });
    return;
  }

  const actionId = interaction.customId.slice(TURN_POST_BUTTON_PREFIX.length);
  const action   = await getTurnActionById(actionId);
  if (!action) {
    await interaction.reply({ content: "Acción no encontrada.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (action.status === "POSTED") {
    await interaction.reply({ content: "Esta acción ya fue publicada.", flags: MessageFlags.Ephemeral });
    return;
  }

  const ctx = await activeContext(action.battleId);
  if (!ctx) {
    await interaction.reply({ content: "Esta batalla ya no está activa.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (ctx.active.id !== action.participantId) {
    await interaction.reply({ content: "Ya no es tu turno.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (ctx.active.userId !== interaction.user.id) {
    await interaction.reply({ content: "Solo el jugador activo puede postear.", flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.deferUpdate();

  const [chars, moves, archetypes] = await Promise.all([
    loadCharacters(), loadMoves(), loadArchetypeMap(),
  ]);
  const caster     = chars.find((c) => c.id === ctx.active.characterId);
  const move       = action.moveId ? moves.get(action.moveId.toLowerCase()) ?? null : null;
  const casterArch = caster ? archetypes.get(caster.archetype.toLowerCase()) : undefined;
  if (!caster) {
    await interaction.editReply({ content: "No pude recomponer la acción. Intenta de nuevo.", components: [] });
    return;
  }

  const { outcome } = computeAttackOutcome(
    { battle: ctx.battle, caster: ctx.active, casterChar: caster, casterArch, move, participants: ctx.participants, chars, archetypes },
    { hitRoll: action.hitRoll, damageRoll: action.damageRoll, ccRolls: action.ccRolls },
  );

  // Snapshot HPs so we can tell which setHp applications were opponent damage.
  const hpBefore = new Map<string, number>();
  for (const p of ctx.participants) hpBefore.set(p.id, p.hp);

  for (const ef of outcome.effects) {
    switch (ef.kind) {
      case "setHp": {
        await updateParticipantHp(ef.participantId, ef.hp);
        // If the HP drop landed on someone OTHER than the caster, it's
        // opponent damage — log it so that target sees it next turn.
        if (ef.participantId !== ctx.active.id) {
          const before = hpBefore.get(ef.participantId) ?? ef.hp;
          const dealt  = before - ef.hp;
          if (dealt > 0) await pushDamageReceived(ef.participantId, dealt);
        }
        break;
      }
      case "setConditions":    await updateParticipantConditions(ef.participantId, ef.conditions); break;
      case "setStatModifiers": await updateParticipantStatModifiers(ef.participantId, ef.stats); break;
      case "setActiveEffect":  await setBattleActiveEffect(ctx.battle.id, ef.effect); break;
    }
  }

  // Caster's own turn ended — clear whatever opponents had piled on them.
  await clearRecentDamages(ctx.active.id);

  await markTurnActionPosted(action.id);

  const freshBattle = await getBattleById(ctx.battle.id);
  const freshParts  = await listParticipants(ctx.battle.id);
  const starterMsg  = freshBattle
    ? await channel.messages.fetch(freshBattle.starterMessageId).catch(() => null)
    : null;
  if (freshBattle && starterMsg) {
    await starterMsg.edit({ embeds: [renderBattleEmbed(freshBattle, freshParts)] });
  }

  for (const msg of outcome.publicMessages) {
    await channel.send({ content: msg });
  }

  await interaction.editReply({ content: "✅ Ataque publicado.", components: [] });

  const latest = await getBattleById(ctx.battle.id);
  if (latest && starterMsg) {
    const ended = await maybeEndBattle(channel, starterMsg, latest);
    if (!ended) await advanceTurn(channel, ctx.battle.id);
  }
}

// -------- Helpers --------

function sameArray(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function sameStats(a: StatModifiers, b: StatModifiers): boolean {
  return a.atk === b.atk && a.def === b.def && a.spAtk === b.spAtk
      && a.spDef === b.spDef && a.spd === b.spd;
}

function applyConditionDiff(
  current:        string[],
  toRemove:       string[],
  toAdd:          string[],
  counterUpdates: { base: string; newN: number }[],
): string[] {
  let next = current.filter((c) => !toRemove.some((base) => isConditionToken(c, base)));
  for (const t of toAdd) if (!next.includes(t)) next.push(t);
  for (const cu of counterUpdates) {
    next = next.filter((c) => !isConditionToken(c, cu.base));
    next.push(`${cu.base}:${cu.newN}`);
  }
  return next;
}

/** Map a stat token prefix (as it appears in move effect values) to its StatModifiers key. */
const STAT_TOKEN_KEYS: Record<string, keyof StatModifiers> = {
  ATK:      "atk",
  DEF:      "def",
  "SP.ATK": "spAtk",
  SP_ATK:   "spAtk",
  SPATK:    "spAtk",
  "SP.DEF": "spDef",
  SP_DEF:   "spDef",
  SPDEF:    "spDef",
  SPD:      "spd",
};
const STAT_TOKEN_RE = /^(SP\.?ATK|SP\.?DEF|SP_ATK|SP_DEF|ATK|DEF|SPD)([+\-]\d+)$/;
function isStatToken(value: string): boolean {
  const m = value.match(STAT_TOKEN_RE);
  return !!m && STAT_TOKEN_KEYS[m[1]] !== undefined;
}
function applyStatTokenInPlace(stats: StatModifiers, token: string): void {
  const m = token.match(STAT_TOKEN_RE);
  if (!m) return;
  const key = STAT_TOKEN_KEYS[m[1]];
  if (!key) return;
  const next = stats[key] + parseInt(m[2], 10);
  stats[key] = Math.max(STAT_MODIFIER_MIN, Math.min(STAT_MODIFIER_MAX, next));
}

function signed(n: number): string { return n >= 0 ? `+${n}` : `${n}`; }

/** Builds the HP/stats header line shown above the attack narrative. Uses
 *  archetype base + statModifiers + condition penalties (BRN/PAR/FRB). The
 *  parenthesised delta surfaces the combined modifier so a reader can tell at
 *  a glance that the stat is boosted or penalised.
 *
 *  `hpDelta` lets callers surface pending cc damage (BRN/PSN/...) immediately
 *  even though the DB hp hasn't been written yet. Negative = loss.
 *
 *  `caster.recentDamages` is a log of individual hits the caster took from
 *  opponents since their last turn, rendered as "(-N)(-M)...".
 */
function buildCasterStatLine(
  caster:    BattleParticipant,
  arch:      ArchetypeData | undefined,
  hpDelta:   number   = 0,
  hpDamages: number[] = [],
): string {
  const entries: Array<[string, Stat, number]> = [
    ["ATK",    Stat.ATK,    caster.statModifiers.atk],
    ["DEF",    Stat.DEF,    caster.statModifiers.def],
    ["SP.ATK", Stat.SP_ATK, caster.statModifiers.spAtk],
    ["SP.DEF", Stat.SP_DEF, caster.statModifiers.spDef],
    ["SPD",    Stat.SPD,    caster.statModifiers.spd],
  ];
  const parts = entries.map(([label, stat, mod]) => {
    const archBase       = statBaseFromArchetype(arch, stat);
    const conditionDelta = statDeltaFromEffects(caster.conditions, stat);
    const totalDelta     = conditionDelta + mod;
    const value          = archBase + totalDelta;
    const bias           = totalDelta !== 0 ? ` (${signed(totalDelta)})` : "";
    return `${label} ${value}${bias}`;
  });
  const hp     = Math.max(0, Math.min(caster.maxHp, caster.hp + hpDelta));
  const allDmg = [...caster.recentDamages, ...hpDamages];
  const dmgTags = allDmg.length > 0
    ? " " + allDmg.map((d) => `(-${d})`).join("")
    : "";
  return `HP ${hp}/${caster.maxHp}${dmgTags} | ${parts.join(" | ")}`;
}

function conditionLine(name: string, value: string): string {
  const base    = value.split(":")[0];
  const label   = CONDITION_LABELS[base] ?? base.toLowerCase().replace(/_/g, " ");
  const shortCd = CONDITION_SHORT_CODES[base];
  return shortCd
    ? `**${name}** ha sido ${label} (${shortCd}).`
    : `**${name}** ha sido ${label}.`;
}

function statTokenLabel(token: string): string {
  const m = token.match(/^([A-Z]{3})([+\-]\d+)$/);
  if (!m) return token;
  const label = STAT_LABELS[m[1] as keyof typeof STAT_LABELS] ?? m[1];
  return `${label} ${m[2]}`;
}

type NarrativeInput = {
  casterName:        string;
  casterStatLine:    string;
  moveName:          string;
  moveCategoryLabel: string;
  target:            BattleParticipant | null;
  hitLog:            HitLog    | null;
  damageLog:         DamageLog | null;
  canAct:            boolean;
  blockingReason:    string | undefined;
  hasMove:           boolean;
  secondaryEffectLines: string[];
};

function buildAttackNarrative(n: NarrativeInput): string {
  const header = `\`\`\`\n${n.casterStatLine}\n\`\`\``;
  if (!n.canAct) {
    return `${header}\n🚫 **${n.casterName}** no puede actuar este turno (${n.blockingReason ?? "estado"}).`;
  }
  // can act but hasn't picked a move yet — no public narrative to publish.
  if (!n.hasMove) return header;
  if (!n.target) {
    return `${header}\n**${n.casterName}** ha usado **${n.moveName}** pero no hay objetivo válido.`;
  }

  const l1 = `${header}\n**${n.casterName}** ha usado **${n.moveName}** contra **${n.target.displayName}**.`;

  // Immune short-circuit: no hit roll was made, no damage, no secondary effects.
  if (n.damageLog?.immune && !n.hitLog) {
    return `${l1}\n🛡️ **${n.target.displayName}** es inmune al ataque — no tiene efecto.`;
  }

  const h = n.hitLog;
  if (!h) return l1;

  let hitLabel: string;
  if (h.crit)               hitLabel = "Acierto Crítico";
  else if (h.hit)           hitLabel = "Acierto";
  else if (h.natural === 1) hitLabel = "Fallo (Natural 1)";
  else                      hitLabel = "Fallo";
  const mod       = h.total - h.roll;
  const modStr    = mod >= 0 ? `+ ${mod}` : `- ${Math.abs(mod)}`;
  const breakdown = h.natural === 20 ? "" : ` (1d20 [${h.roll}] ${modStr})`;
  const l2        = `🎯 HIT ${h.total}${breakdown} | ${hitLabel}`;

  if (!h.hit) {
    return [l1, l2, "No ha podido atacar."].join("\n");
  }

  const lines: string[] = [l1, l2];
  const d = n.damageLog;
  if (d) {
    if (d.immune) {
      lines.push(`**${n.target.displayName}** es inmune al ataque — no recibe daño.`);
    } else {
      const terms = [
        `${d.diceLabel}[${d.diceRolls.join("+")}]`,
        `${d.atkLabel} ${signed(d.atkMod)}`,
      ];
      if (d.stab)          terms.push(`STAB ${signed(d.stab)}`);
      if (d.effectiveness) terms.push(`Efectividad ${signed(d.effectiveness)}`);
      const critTag = d.critMult > 1 ? ` ×${d.critMult}` : "";
      lines.push(`⚔️ Inflige **${d.preReductionDmg}** daño (${terms.join(" + ")})${critTag}.`);
      lines.push(`**${n.target.displayName}** recibe **${d.final}** de daño (${d.preReductionDmg} − ${d.defLabel} ${d.defMod}).`);
    }
  }

  for (const sec of n.secondaryEffectLines) lines.push(sec);
  return lines.join("\n");
}
