import { useEffect, useState } from "react";
import { useApi, request } from "../hooks/useApi.js";
import { useGuildId } from "../hooks/useGuildId.js";
import CharacterForm, { CharacterValues, UserOption, PokemonEntry, AbilityOption, MoveOption } from "../components/CharacterForm.js";
import type { CharacterSheetData, EnrichedAbility, EnrichedMove, AppendRowRequest, UpdateRowRequest, SuperClassData, EconomyUserDto } from "@nul/shared";
import {
  PokemonType,
  parseAbilityData, formatTrigger, formatEffect, formatEffectCondition, EFFECT_CATEGORY_STYLE,
  parseMoveData, formatHitRoll, formatDamageRoll, formatMoveEffectCondition, formatMoveEffect,
  MOVE_CATEGORY_STYLE, MOVE_CATEGORY_ICON, MOVE_CATEGORY_LABELS,
  parseArchetypeData,
  type AbilityData, type MoveData, type ArchetypeData,
} from "@nul/shared";

const SHEET = "CHARACTERS";

interface Character extends CharacterValues {
  rowIndex:      number;
  id:            string;
  abilityData:   AbilityData | null;
  moveDataList:  (MoveData | null)[];
  archetypeData: ArchetypeData | null;
}

const ARCH_COLORS: Record<string, string> = {
  Defense:"#3ba55c", Offense:"#ed4245", Support:"#faa61a",
};

function TypeBadge({ type }: { type: string }) {
  if (!type) return null;
  const pt = PokemonType.parseFrom(type);
  if (!pt) return <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{type}</span>;
  return (
    <img src={pt.symbolUrl} alt={pt.displayName} title={pt.displayName}
      style={{ height: 24, objectFit: "contain" }} />
  );
}

function col(row: CharacterSheetData["rows"][number], key: string): string {
  const found = Object.keys(row).find((k) => k.toLowerCase() === key.toLowerCase());
  const val = found ? row[found] : null;
  if (val === null || val === undefined || typeof val === "object") return "";
  return String(val);
}

function extractAbility(row: CharacterSheetData["rows"][number]): AbilityData | null {
  const found = Object.keys(row).find((k) => k.toLowerCase() === "ability");
  const val = found ? row[found] : null;
  if (!val || typeof val !== "object") return null;
  const enriched = val as EnrichedAbility;
  return parseAbilityData(enriched as Record<string, unknown>, (enriched.effects ?? []) as Record<string, unknown>[]);
}

function extractArchetype(row: CharacterSheetData["rows"][number]): ArchetypeData | null {
  const found = Object.keys(row).find((k) => k.toLowerCase() === "archetype");
  const val = found ? row[found] : null;
  if (!val || typeof val !== "object" || Array.isArray(val)) return null;
  return parseArchetypeData(val as Record<string, unknown>);
}

function extractMoves(row: CharacterSheetData["rows"][number]): (MoveData | null)[] {
  const found = Object.keys(row).find((k) => k.toLowerCase() === "moves");
  const val = found ? row[found] : null;
  if (!Array.isArray(val)) return [null, null, null, null];
  return (val as EnrichedMove[]).map((m) =>
    m ? parseMoveData(m as Record<string, unknown>, (m.effects ?? []) as Record<string, unknown>[]) : null
  );
}

function computeNextId(chars: Character[]): string {
  const max = chars.reduce((m, c) => Math.max(m, parseInt(c.id, 10) || 0), 0);
  return String(max + 1);
}

function parseChars(data: CharacterSheetData): Character[] {
  return data.rows.map((row, i) => {
    const movesetStr  = col(row, "moveset");
    const moveNames   = movesetStr.split(",").map((m) => m.trim()).filter(Boolean);
    const abilityData   = extractAbility(row);
    const moveDataList  = extractMoves(row);
    const archetypeData = extractArchetype(row);
    while (moveDataList.length < 4) moveDataList.push(null);
    return {
      rowIndex:    i,
      id:          col(row, "id"),
      isPublic:    col(row, "public") || "TRUE",
      user:        col(row, "discord"),
      name:        col(row, "name"),
      superName:   col(row, "supername"),
      super:       col(row, "super"),
      age:         col(row, "age"),
      birthday:    col(row, "birthday"),
      gender:      col(row, "gender"),
      height:      col(row, "height"),
      pokemon:     col(row, "pokemon"),
      pokemonId:   col(row, "pokemonid"),
      type1:       col(row, "type1"),
      type2:       col(row, "type2"),
      ability:     abilityData?.id ?? col(row, "ability"),
      abilityData,
      moveDataList,
      archetypeData,
      move1:       moveNames[0] ?? "",
      move2:       moveNames[1] ?? "",
      move3:       moveNames[2] ?? "",
      move4:       moveNames[3] ?? "",
      archetype:   archetypeData?.name ?? col(row, "archetype"),
    };
  });
}

function toValues(v: CharacterValues): (string | number)[] {
  const moveset = [v.move1, v.move2, v.move3, v.move4].filter(Boolean).join(", ");
  return [v.isPublic, v.user, v.name, v.superName, v.super, v.age, v.birthday, v.gender, v.height,
          v.pokemon, v.pokemonId, v.type1, v.type2, v.ability, moveset, v.archetype];
}

interface Props {
  userFilter?: string;
  userLabel?:  string;
  onBack?:     () => void;
}

export default function Characters({ userFilter, userLabel, onBack }: Props) {
  const guildId = useGuildId();
  const { data, loading, error, call } = useApi<CharacterSheetData>();
  const { data: usersData,      call: callUsers      } = useApi<EconomyUserDto[]>();
  const { data: pokedexData,    call: callPokedex    } = useApi<PokemonEntry[]>();
  const { data: abilitiesData,  call: callAbilities  } = useApi<AbilityData[]>();
  const { data: movesData,      call: callMoves      } = useApi<MoveData[]>();
  const { data: superClassesData, call: callSuperClasses } = useApi<SuperClassData[]>();
  const [showAdd, setShowAdd]     = useState(false);
  const [editing, setEditing]     = useState<Character | null>(null);
  const [saving, setSaving]       = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => { refresh(); }, [userFilter]);
  useEffect(() => { if (guildId) callUsers(`/economy/users?guildId=${encodeURIComponent(guildId)}`); }, [guildId]);
  useEffect(() => { callPokedex("/pokedex"); }, []);
  useEffect(() => { callAbilities("/abilities"); }, []);
  useEffect(() => { callMoves("/moves"); }, []);
  useEffect(() => { callSuperClasses("/super-classes"); }, []);

  const userOptions: UserOption[] = (usersData ?? [])
    .filter((u) => u.username)
    .map((u) => ({ discord: u.username, username: u.username }));

  const abilityOptions: AbilityOption[] = (abilitiesData ?? [])
    .map((a) => ({ id: a.id, name: a.name }))
    .filter((a) => a.id);

  const moveOptions: MoveOption[] = (movesData ?? [])
    .map((m) => ({ id: m.id, name: m.name }))
    .filter((m) => m.id);

  const superClasses = superClassesData ?? [];
  const findSuper = (name: string) =>
    superClasses.find((s) => s.name.toLowerCase() === name.toLowerCase());

  const chars = data ? parseChars(data) : [];

  function refresh() {
    if (userFilter) call(`/user/${encodeURIComponent(userFilter)}/characters`);
    else call(`/characters`);
  }

  async function handleAdd(v: CharacterValues) {
    setSaving(true); setSaveError(null);
    const nextId = computeNextId(chars);
    const res = await request<void>("/sheets/rows", {
      method: "POST",
      body: JSON.stringify({ sheetName: SHEET, values: [nextId, ...toValues(v)] } satisfies AppendRowRequest),
    });
    setSaving(false);
    if (res.success) { setShowAdd(false); refresh(); }
    else setSaveError(res.error ?? "Error al guardar");
  }

  async function handleEdit(v: CharacterValues) {
    if (!editing) return;
    setSaving(true); setSaveError(null);
    const res = await request<void>("/sheets/rows", {
      method: "PUT",
      body: JSON.stringify({ sheetName: SHEET, rowIndex: editing.rowIndex, values: [editing.id, ...toValues(v)] } satisfies UpdateRowRequest),
    });
    setSaving(false);
    if (res.success) { setEditing(null); refresh(); }
    else setSaveError(res.error ?? "Error al actualizar");
  }

  async function handleDelete(c: Character) {
    if (!window.confirm(`¿Eliminar el personaje "${c.name}"?`)) return;
    const res = await request<void>(`/sheets/${SHEET}/rows?rowIndex=${c.rowIndex}`, { method: "DELETE" });
    if (res.success) refresh();
    else alert(res.error ?? "Error al eliminar");
  }

  const title    = userFilter ? `Personajes de ${userLabel ?? userFilter}` : "Personajes";
  const subtitle = loading ? "Cargando…" : `${chars.length} personaje${chars.length !== 1 ? "s" : ""}`;

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, overflow: "hidden" }}>
      <div className="page-header">
        <div className="page-header-left">
          {onBack && <button className="back-btn" onClick={onBack}>← Usuarios</button>}
          <div>
            <p className="page-title">{title}</p>
            <p className="page-subtitle">{subtitle}</p>
          </div>
        </div>
        <button onClick={() => { setSaveError(null); setShowAdd(true); }}>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M7 1v12M1 7h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
          </svg>
          Agregar Personaje
        </button>
      </div>

      {error && <p className="error-banner">{error}</p>}

      <div style={{ flex: 1, overflowY: "auto", padding: "24px 28px" }}>
        {loading ? (
          <div className="empty-state"><p className="muted">Cargando personajes…</p></div>
        ) : chars.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">⚔️</div>
            <p className="empty-title">Sin personajes</p>
            <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
              {userFilter ? "Este usuario no tiene personajes aún." : "Agrega el primer personaje."}
            </p>
          </div>
        ) : (
          <div style={s.grid}>
            {chars.map((c) => {
              const superClass = findSuper(c.super);
              const superColor = superClass?.color || "#555";
              const superIcon  = superClass?.icon  || "";
              const moves = [c.move1, c.move2, c.move3, c.move4].filter(Boolean);
              return (
                <div key={c.rowIndex} style={{ ...s.card, borderLeftColor: superColor }}
                  onClick={() => { setSaveError(null); setEditing(c); }}>

                  {/* Header */}
                  <div style={s.cardHeader}>
                    <div>
                      <p style={s.charName}>{c.name}</p>
                      {c.superName && <p style={s.superName}>{c.superName}</p>}
                    </div>
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap", justifyContent: "flex-end" }}>
                      {c.isPublic === "FALSE" && (
                        <span className="badge" style={{ background: "transparent", color: "var(--text-muted)", border: "1px solid var(--border)", fontSize: 10 }}>🔒 Privado</span>
                      )}
                      <span className="badge" style={{ background: "transparent", color: superColor, border: `1px solid ${superColor}` }}>{superIcon ? `${superIcon} ` : ""}{c.super}</span>
                      <span className="badge" style={{ background: "transparent", color: ARCH_COLORS[c.archetype] ?? "var(--text-muted)", border: `1px solid ${ARCH_COLORS[c.archetype] ?? "var(--border)"}` }}>
                        {c.archetypeData?.emoji ? `${c.archetypeData.emoji} ` : ""}{c.archetype}
                      </span>
                    </div>
                  </div>

                  {/* Discord handle — global view only */}
                  {!userFilter && (
                    <p style={s.discord}>@{c.user}</p>
                  )}

                  {/* Archetype stats */}
                  {c.archetypeData && (() => {
                    const a = c.archetypeData!;
                    const stats = [
                      { label: "HP",     value: a.hp },
                      { label: "ATK",    value: a.atk },
                      { label: "DEF",    value: a.def },
                      { label: "SP.ATK", value: a.spAtk },
                      { label: "SP.DEF", value: a.spDef },
                      { label: "SPD",    value: a.spd },
                      { label: "ACC",    value: a.acc },
                    ];
                    return (
                      <div style={s.archetypeStats}>
                        {stats.map(({ label, value }) => (
                          <div key={label} style={s.archStatCell}>
                            <p style={s.archStatLabel}>{label}</p>
                            <p style={s.archStatValue}>{value || "—"}</p>
                          </div>
                        ))}
                      </div>
                    );
                  })()}

                  {/* Pokémon */}
                  <div style={s.pokemonRow}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/poke-ball.png"
                        alt="" style={{ width: 24, height: 24, imageRendering: "pixelated" }} />
                      <p style={s.pokemonName}>{c.pokemon}</p>
                    </div>
                    <div className="types-wrap" style={{ justifyContent: "flex-end" }}>
                      <TypeBadge type={c.type1} />
                      <TypeBadge type={c.type2} />
                    </div>
                  </div>

                  {/* Ability */}
                  {c.abilityData ? (() => {
                    const ab       = c.abilityData;
                    const rollLine = formatEffectCondition(ab);
                    return (
                      <div style={s.abilityBlock}>
                        <div style={s.abilityHeader}>
                          <p style={s.abilityName}>{ab.name}</p>
                        </div>
                        {(ab.triggers ?? []).length > 0 && (
                          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                            {(ab.triggers ?? []).map((tr, i) => (
                              <p key={i} style={s.abilityTrigger}>⚡ {formatTrigger(tr)}</p>
                            ))}
                          </div>
                        )}
                        {rollLine && (
                          <p style={s.abilityCondition}>{rollLine}</p>
                        )}
                        {ab.effects.length > 0 && (
                          <div style={s.chipRow}>
                            {ab.effects.map((ef, i) => {
                              const st = EFFECT_CATEGORY_STYLE[ef.category?.toUpperCase()] ?? { bg: "var(--tag-neutral-bg)", color: "var(--tag-neutral-fg)", border: "var(--tag-neutral-border)" };
                              return (
                                <span key={i} style={{ ...s.effectChip, background: st.bg, color: st.color, border: `1px solid ${st.border}` }}>
                                  {formatEffect(ef)}
                                </span>
                              );
                            })}
                          </div>
                        )}
                        {ab.entry && <p style={s.abilityEntry}>{ab.entry}</p>}
                      </div>
                    );
                  })() : (
                    c.ability && <p style={s.ability}>{c.ability}</p>
                  )}

                  {/* Stats */}
                  <div style={s.statsGrid}>
                    {[
                      { icon: "🎂", label: "Edad",       value: c.age ? `${c.age} años` : "—" },
                      { icon: "📅", label: "Cumpleaños", value: c.birthday || "—" },
                      { icon: "⚧",  label: "Género",     value: c.gender || "—" },
                      { icon: "📏", label: "Altura",     value: c.height ? `${c.height} cm` : "—" },
                    ].map(({ icon, label, value }) => (
                      <div key={label} style={s.statChip}>
                        <p style={s.statLabel}>{icon} {label}</p>
                        <p style={s.statValue}>{value}</p>
                      </div>
                    ))}
                  </div>

                  {/* Moveset */}
                  {(() => {
                    const moveNames = [c.move1, c.move2, c.move3, c.move4];
                    const hasAny = moveNames.some(Boolean);
                    if (!hasAny) return null;
                    return (
                      <div>
                        <p style={s.sectionLabel}>Moveset</p>
                        <div style={{ display: "flex", flexDirection: "column", gap: 5, marginTop: 6 }}>
                          {moveNames.map((name, idx) => {
                            if (!name) return null;
                            const md = c.moveDataList[idx];
                            if (!md) {
                              return (
                                <div key={idx} style={s.moveRow}>
                                  <span style={s.moveNum}>{idx + 1}</span>
                                  <span style={s.moveNameText}>{name}</span>
                                </div>
                              );
                            }
                            const pt       = PokemonType.parseFrom(md.type);
                            const catSt    = MOVE_CATEGORY_STYLE[md.category] ?? { bg: "var(--tag-neutral-bg)", color: "var(--tag-neutral-fg)", border: "var(--tag-neutral-border)" };
                            const hitLine  = formatHitRoll(md);
                            const dmgLine  = formatDamageRoll(md);
                            const effLine  = formatMoveEffectCondition(md);
                            return (
                              <div key={idx} style={s.moveBlock}>
                                <div style={s.moveBlockHeader}>
                                  <span style={s.moveNum}>{idx + 1}</span>
                                  <span style={s.moveNameText}>{md.name}</span>
                                  <div style={{ display: "flex", gap: 4, alignItems: "center", marginLeft: "auto", flexShrink: 0 }}>
                                    {pt && (
                                      <img src={pt.symbolUrl} alt={pt.displayName} title={pt.displayName}
                                        style={{ height: 18, objectFit: "contain" }} />
                                    )}
                                    {MOVE_CATEGORY_ICON[md.category] ? (
                                      <img src={MOVE_CATEGORY_ICON[md.category]} alt={MOVE_CATEGORY_LABELS[md.category] ?? md.category}
                                        title={MOVE_CATEGORY_LABELS[md.category] ?? md.category}
                                        style={{ height: 18, objectFit: "contain" }} />
                                    ) : (
                                      <span style={{ ...s.catChip, background: catSt.bg, color: catSt.color, border: `1px solid ${catSt.border}` }}>
                                        {md.category}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                {(hitLine || dmgLine || effLine) && (
                                  <div style={{ display: "flex", flexDirection: "column", gap: 3, paddingLeft: 22 }}>
                                    {hitLine  && <p style={s.moveRollLine}>{hitLine}</p>}
                                    {dmgLine  && <p style={{ ...s.moveRollLine, color: "var(--text-orange)" }}>{dmgLine}</p>}
                                    {effLine  && <span style={s.effCondBadge}>{effLine}</span>}
                                  </div>
                                )}
                                {md.effects.length > 0 && (
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4, paddingLeft: 22 }}>
                                    {md.effects.map((ef, j) => {
                                      const st = EFFECT_CATEGORY_STYLE[ef.category?.toUpperCase()] ?? { bg: "var(--tag-neutral-bg)", color: "var(--tag-neutral-fg)", border: "var(--tag-neutral-border)" };
                                      return (
                                        <span key={j} style={{ ...s.effectChip, background: st.bg, color: st.color, border: `1px solid ${st.border}` }}>
                                          {formatMoveEffect(ef)}
                                        </span>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                  {/* Delete */}
                  <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "auto", paddingTop: 4 }}>
                    <button className="ghost" style={{ fontSize: 12, color: "var(--danger)", padding: "4px 10px" }}
                      onClick={(e) => { e.stopPropagation(); handleDelete(c); }}>
                      Eliminar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showAdd && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && setShowAdd(false)}>
          <div className="modal">
            <CharacterForm
              initial={userFilter ? { user: userFilter } : undefined}
              lockUser={!!userFilter}
              users={userOptions}
              pokedex={pokedexData ?? []}
              abilities={abilityOptions}
              moves={moveOptions}
              superClasses={superClasses}
              isEdit={false} saving={saving} error={saveError}
              onSubmit={handleAdd} onClose={() => setShowAdd(false)}
            />
          </div>
        </div>
      )}

      {editing && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && setEditing(null)}>
          <div className="modal">
            <CharacterForm
              initial={editing}
              lockUser={!!userFilter}
              users={userOptions}
              pokedex={pokedexData ?? []}
              abilities={abilityOptions}
              moves={moveOptions}
              superClasses={superClasses}
              isEdit={true} saving={saving} error={saveError}
              onSubmit={handleEdit} onClose={() => setEditing(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
    gap: 14,
  },
  card: {
    background: "var(--surface)",
    border: "1px solid var(--border)",
    borderLeft: "3px solid",
    borderRadius: 10,
    padding: 16,
    cursor: "pointer",
    display: "flex",
    flexDirection: "column",
    gap: 12,
    transition: "background 0.15s",
  },
  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  charName:    { fontSize: 16, fontWeight: 700, lineHeight: 1.2 },
  superName:   { fontSize: 12, color: "var(--text-muted)", fontStyle: "italic", marginTop: 2 },
  discord:     { fontSize: 12, color: "var(--text-muted)", marginTop: -6 },
  pokemonRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-end",
    background: "var(--bg)",
    borderRadius: 8,
    padding: "10px 12px",
    gap: 8,
  },
  pokemonName: { fontSize: 14, fontWeight: 600, textTransform: "capitalize" },
  ability:     { fontSize: 12, color: "var(--text-muted)", marginTop: 2 },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 6,
  },
  statChip: {
    background: "var(--bg)",
    borderRadius: 6,
    padding: "6px 10px",
  },
  statLabel: { fontSize: 10, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em" },
  statValue: { fontSize: 13, fontWeight: 500, marginTop: 2 },
  sectionLabel: { fontSize: 10, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em" },
  moveChip: {
    background: "var(--bg)",
    border: "1px solid var(--border)",
    borderRadius: 4,
    padding: "3px 8px",
    fontSize: 11,
    color: "var(--text-muted)",
  },
  moveRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    background: "var(--bg)",
    borderRadius: 6,
    padding: "6px 10px",
  },
  moveBlock: {
    background: "var(--bg)",
    border: "1px solid var(--border)",
    borderRadius: 6,
    padding: "8px 10px",
    display: "flex",
    flexDirection: "column" as const,
    gap: 5,
  },
  moveBlockHeader: {
    display: "flex",
    alignItems: "center",
    gap: 6,
  },
  moveNum: {
    width: 16,
    height: 16,
    borderRadius: "50%",
    background: "var(--border)",
    color: "var(--text-muted)",
    fontSize: 9,
    fontWeight: 700,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  moveNameText: { fontSize: 12, fontWeight: 600 },
  catChip:      { fontSize: 9, fontWeight: 700, padding: "2px 6px", borderRadius: 3 },
  moveRollLine: { fontSize: 11, color: "var(--text-muted)", fontStyle: "italic" },
  effCondBadge: {
    fontSize: 10, fontWeight: 700, color: "var(--tag-gold-fg)",
    background: "var(--tag-gold-bg)", border: "1px solid var(--tag-gold-border)",
    borderRadius: 4, padding: "2px 6px", alignSelf: "flex-start" as const,
  },
  abilityBlock: {
    background: "var(--bg)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    padding: "10px 12px",
    display: "flex",
    flexDirection: "column",
    gap: 5,
  },
  abilityHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  abilityName:    { fontSize: 13, fontWeight: 700 },
  abilityTrigger: { fontSize: 11, color: "var(--text-muted)", fontStyle: "italic" },
  abilityCondition: {
    fontSize: 11, fontWeight: 700, color: "var(--tag-gold-fg)",
    background: "var(--tag-gold-bg)", border: "1px solid var(--tag-gold-border)",
    borderRadius: 4, padding: "3px 8px", alignSelf: "flex-start" as const,
  },
  abilityEntry: { fontSize: 12, color: "var(--text-muted)", lineHeight: 1.5 },
  chipRow:      { display: "flex", flexWrap: "wrap" as const, gap: 4, marginTop: 2 },
  effectChip:   { fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 4 },
  archetypeStats: {
    display: "grid",
    gridTemplateColumns: "repeat(7, 1fr)",
    gap: 4,
    background: "var(--bg)",
    borderRadius: 8,
    padding: "8px 10px",
  },
  archStatCell:  { display: "flex", flexDirection: "column" as const, alignItems: "center", gap: 2 },
  archStatLabel: { fontSize: 9, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" as const, letterSpacing: "0.04em" },
  archStatValue: { fontSize: 13, fontWeight: 700 },
};
