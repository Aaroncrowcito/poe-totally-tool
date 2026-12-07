// Generadores concretos: de las opciones elegidas en la interfaz a la búsqueda del stash.
import {
  allOf, anyOf, atLeast, between, escapeRe, join, bestToken, labelSuffix, modKey, numericTerm, tokensFor, uniqueRegex,
  type ModEntry, type RegexData,
} from './regexGen'
import { tr } from './i18n'

export type Rarity = 'normal' | 'magic' | 'rare'
export type Tri = 'any' | 'yes' | 'no'
const RARITIES: Rarity[] = ['normal', 'magic', 'rare']

const tokenCache = new WeakMap<object, Map<string, string>>()
function cachedTokens(key: object, mods: ModEntry[], extra: string[]): Map<string, string> {
  let t = tokenCache.get(key)
  if (!t) tokenCache.set(key, (t = tokensFor(mods, extra)))
  return t
}

/** Propiedades numéricas: "Item Rarity: +45%" etc. */
function propTerm(d: RegexData, label: string, allLabels: string[], min: number | null | undefined, round: boolean): string {
  if (!min || min <= 0) return ''
  return `"${escapeRe(labelSuffix(label, allLabels))}: \\+${atLeast(min, round)}%"`
}

/** Rareza: "Rarity: Rare". Vacío si están todas o ninguna. */
function rarityTerm(d: RegexData, chosen: Rarity[], allowed: Rarity[] = RARITIES): string {
  const sel = allowed.filter((r) => chosen.includes(r))
  if (!sel.length || sel.length === allowed.length) return ''
  const s = d.strings
  const label = s.rarity.toLowerCase()
  const vals = sel.map((r) => s[r].toLowerCase().slice(0, 3))
  return `"${escapeRe(label)}: ${vals.length > 1 ? `(${vals.join('|')})` : vals[0]}"`
}

function corruptedTerm(d: RegexData, v: Tri): string {
  if (v === 'any') return ''
  const c = d.strings.corrupted.toLowerCase()
  return v === 'yes' ? `"${c}"` : `"!${c}"`
}

/** Mods deseados: cualquiera (OR) o todos (AND). */
function wantTerm(tokens: string[], mode: 'any' | 'all'): string {
  return mode === 'all' ? allOf(tokens) : anyOf(tokens)
}

// ---------- Waystones ----------

export interface WaystoneOpts {
  avoid: string[]
  want: string[]
  wantMode: 'any' | 'all'
  itemRarity?: number | null
  packSize?: number | null
  monsterRarity?: number | null
  effectiveness?: number | null
  dropChance?: number | null
  tierMin?: number | null
  tierMax?: number | null
  rarity: Rarity[]
  corrupted: Tri
  delirious?: number | null
  round: boolean
}

export function waystoneLabels(d: RegexData) {
  const s = d.strings
  return [s.itemRarity, s.packSize, s.monsterRarity, s.monsterEffectiveness, s.waystoneDropChance, s.waystoneTier]
}

export function waystoneTokens(d: RegexData) {
  return cachedTokens(d.waystone, d.waystone, [...waystoneLabels(d), d.strings.delirious])
}

export function buildWaystone(d: RegexData, o: WaystoneOpts): string {
  const s = d.strings
  const tok = waystoneTokens(d)
  const pick = (keys: string[]) => keys.map((k) => tok.get(k) ?? '').filter(Boolean)
  const labels = waystoneLabels(d)
  const tierLabel = escapeRe(labelSuffix(s.waystoneTier, labels))
  let tier = ''
  const tMin = o.tierMin ?? 1
  const tMax = o.tierMax ?? 16
  if (tMin > 1 || tMax < 16) tier = `"${tierLabel}: ${between(Math.max(1, tMin), Math.min(16, tMax))}\\b"`
  return join(
    anyOf(pick(o.avoid), true),
    wantTerm(pick(o.want), o.wantMode),
    propTerm(d, s.itemRarity, labels, o.itemRarity, o.round),
    propTerm(d, s.packSize, labels, o.packSize, o.round),
    propTerm(d, s.monsterRarity, labels, o.monsterRarity, o.round),
    propTerm(d, s.monsterEffectiveness, labels, o.effectiveness, o.round),
    propTerm(d, s.waystoneDropChance, labels, o.dropChance, o.round),
    tier,
    rarityTerm(d, o.rarity),
    corruptedTerm(d, o.corrupted),
    o.delirious ? `"${numericTerm(s.delirious, atLeast(o.delirious, o.round), d.waystone.flatMap((m) => m.lines))}"` : '',
  )
}

// ---------- Tablets ----------

export interface TabletOpts {
  want: string[]
  wantMode: 'any' | 'all'
  types: string[]
  rarity: Rarity[]
  minUses?: number | null
}

export function tabletTokens(d: RegexData) {
  return cachedTokens(d.tablet, d.tablet, Object.values(d.tabletTypes))
}

export function buildTablet(d: RegexData, o: TabletOpts): string {
  const tok = tabletTokens(d)
  const names = Object.entries(d.tabletTypes)
  const allTypes = names.length
  const others = d.tablet.flatMap((m) => m.lines)
  const typeTerms =
    o.types.length && o.types.length < allTypes
      ? o.types.map((t) => uniqueRegex([d.tabletTypes[t]], [...names.filter(([k]) => k !== t).map(([, n]) => n), ...others]))
      : []
  return join(
    wantTerm(o.want.map((k) => tok.get(k) ?? '').filter(Boolean), o.wantMode),
    anyOf(typeTerms),
    rarityTerm(d, o.rarity),
    o.minUses && o.minUses > 1 ? `"${numericTerm(d.strings.usesRemaining, atLeast(o.minUses), others)}"` : '',
  )
}

// ---------- Reliquias ----------

export interface RelicOpts {
  prefixes: string[]
  prefixMode: 'any' | 'all'
  suffixes: string[]
  suffixMode: 'any' | 'all'
}

export function relicTokens(d: RegexData) {
  return cachedTokens(d.relic, d.relic, [])
}

export function buildRelic(d: RegexData, o: RelicOpts): string {
  const tok = relicTokens(d)
  const pick = (keys: string[]) => keys.map((k) => tok.get(k) ?? '').filter(Boolean)
  return join(wantTerm(pick(o.prefixes), o.prefixMode), wantTerm(pick(o.suffixes), o.suffixMode))
}

// ---------- Vendedor ----------

/** Opciones del vendedor: id -> stat del juego cuyo texto se busca. */
export const VENDOR_GROUPS: { title: string; en: string; items: { id: string; label: string; en: string; stat?: string; prop?: 'quality' | 'sockets' }[] }[] = [
  {
    title: 'Propiedades', en: 'Properties',
    items: [
      { id: 'quality', label: 'Calidad', en: 'Quality', prop: 'quality' },
      { id: 'sockets', label: 'Engarces', en: 'Sockets', prop: 'sockets' },
      { id: 'attackSpeed', label: tr('Velocidad de ataque'), en: 'Attack speed', stat: 'local_attack_speed_+%' },
      { id: 'castSpeed', label: tr('Velocidad de lanzamiento'), en: 'Cast speed', stat: 'base_cast_speed_+%' },
    ],
  },
  {
    title: 'Resistencias', en: 'Resistances',
    items: [
      { id: 'fireRes', label: 'Fuego', en: 'Fire', stat: 'base_fire_damage_resistance_%' },
      { id: 'coldRes', label: 'Hielo', en: 'Cold', stat: 'base_cold_damage_resistance_%' },
      { id: 'lightRes', label: 'Rayo', en: 'Lightning', stat: 'base_lightning_damage_resistance_%' },
      { id: 'chaosRes', label: 'Caos', en: 'Chaos', stat: 'base_chaos_damage_resistance_%' },
    ],
  },
  {
    title: tr('Daño y defensa'), en: 'Damage and defence',
    items: [
      { id: 'phys', label: tr('Daño físico'), en: 'Physical damage', stat: 'local_physical_damage_+%' },
      { id: 'spell', label: tr('Daño de hechizos'), en: 'Spell damage', stat: 'spell_damage_+%' },
      { id: 'ele', label: tr('Daño elemental con ataques'), en: 'Elemental attack damage', stat: 'elemental_damage_with_attack_skills_+%' },
      { id: 'fire', label: tr('Daño de fuego'), en: 'Fire damage', stat: 'fire_damage_+%' },
      { id: 'cold', label: tr('Daño de hielo'), en: 'Cold damage', stat: 'cold_damage_+%' },
      { id: 'light', label: tr('Daño de rayo'), en: 'Lightning damage', stat: 'lightning_damage_+%' },
      { id: 'chaos', label: tr('Daño de caos'), en: 'Chaos damage', stat: 'chaos_damage_+%' },
      { id: 'spirit', label: tr('Espíritu'), en: 'Spirit', stat: 'base_spirit_from_equipment' },
      { id: 'rarity', label: tr('Rareza de objetos'), en: 'Item rarity', stat: 'base_item_found_rarity_+%' },
      { id: 'life', label: tr('Vida máxima'), en: 'Maximum life', stat: 'base_maximum_life' },
      { id: 'mana', label: tr('Maná máximo'), en: 'Maximum mana', stat: 'base_maximum_mana' },
    ],
  },
  {
    title: tr('Niveles de habilidades'), en: 'Skill levels',
    items: [
      { id: 'lvlSpell', label: 'Hechizos', en: 'Spells', stat: 'spell_skill_gem_level_+' },
      { id: 'lvlMinion', label: 'Esbirros', en: 'Minions', stat: 'minion_skill_gem_level_+' },
      { id: 'lvlMelee', label: 'Cuerpo a cuerpo', en: 'Melee', stat: 'melee_skill_gem_level_+' },
      { id: 'lvlProj', label: 'Proyectiles', en: 'Projectiles', stat: 'projectile_skill_gem_level_+' },
      { id: 'lvlAttack', label: 'Ataque', en: 'Attack', stat: 'attack_skill_gem_level_+' },
      { id: 'lvlFire', label: tr('Hechizos de fuego'), en: 'Fire spells', stat: 'fire_spell_skill_gem_level_+' },
      { id: 'lvlCold', label: tr('Hechizos de hielo'), en: 'Cold spells', stat: 'cold_spell_skill_gem_level_+' },
      { id: 'lvlLight', label: tr('Hechizos de rayo'), en: 'Lightning spells', stat: 'lightning_spell_skill_gem_level_+' },
      { id: 'lvlChaos', label: tr('Hechizos de caos'), en: 'Chaos spells', stat: 'chaos_spell_skill_gem_level_+' },
      { id: 'lvlPhys', label: tr('Hechizos físicos'), en: 'Physical spells', stat: 'physical_spell_skill_gem_level_+' },
    ],
  },
  {
    title: 'Atributos', en: 'Attributes',
    items: [
      { id: 'str', label: 'Fuerza', en: 'Strength', stat: 'additional_strength' },
      { id: 'dex', label: 'Destreza', en: 'Dexterity', stat: 'additional_dexterity' },
      { id: 'int', label: 'Inteligencia', en: 'Intelligence', stat: 'additional_intelligence' },
    ],
  },
]

export interface VendorOpts {
  picked: string[]
  /** Velocidad de movimiento mínima (10, 15…); null = no buscar. */
  movement?: number | null
  ilvlMin?: number | null
  ilvlMax?: number | null
  clvlMin?: number | null
  clvlMax?: number | null
  rarity: Rarity[]
  classes: string[]
}

/** "Item Level: 75" entre min y max (dos términos: mínimo y "no más de"). */
function levelTerms(prefix: string, min?: number | null, max?: number | null): string {
  const p = escapeRe(prefix.toLowerCase())
  return join(min && min > 1 ? `"${p}${atLeast(min)}"` : '', max && max < 100 ? `"!${p}${atLeast(max + 1)}"` : '')
}

export function buildVendor(d: RegexData, o: VendorOpts): string {
  const s = d.strings
  const pool = d.itemMods.flat()
  const terms: string[] = []
  for (const g of VENDOR_GROUPS)
    for (const it of g.items) {
      if (!o.picked.includes(it.id)) continue
      if (it.prop) terms.push(`${(it.prop === 'quality' ? s.quality : s.sockets).toLowerCase()}:`)
      else if (it.stat && d.stats[it.stat]) {
        const text = d.stats[it.stat]!
        terms.push(bestToken(text, pool))
      }
    }
  if (o.movement && d.stats['base_movement_velocity_+%']) {
    terms.push(numericTerm(d.stats['base_movement_velocity_+%']!, atLeast(o.movement), pool.filter((p) => p !== d.stats['base_movement_velocity_+%'])))
  }
  const classTerms = o.classes.length
    ? anyOf(
        o.classes
          .map((id) => d.itemClasses.find((c) => c.id === id)?.name)
          .filter((n): n is string => !!n)
          .map((n) => escapeRe(`${s.itemClass.toLowerCase()}: ${n.toLowerCase()}`)),
      )
    : ''
  return join(
    anyOf(terms),
    rarityTerm(d, o.rarity),
    classTerms,
    levelTerms(`${s.itemLevel}: `, o.ilvlMin, o.ilvlMax),
    levelTerms(`${s.level} `, o.clvlMin, o.clvlMax),
  )
}

// ---------- Objetos (por base) ----------

export interface ItemOpts {
  bases: string[]
  rarity: Rarity[]
  similar: boolean
}

export function similarBases(d: RegexData, names: string[]): string[] {
  const out = new Set(names)
  for (const n of names) {
    const b = d.bases.find((x) => x.name === n)
    if (!b) continue
    for (const x of d.bases) if (x.cls === b.cls && Math.abs(x.lvl - b.lvl) <= 10) out.add(x.name)
  }
  return [...out]
}

export function buildItem(d: RegexData, o: ItemOpts): string {
  const names = o.similar ? similarBases(d, o.bases) : o.bases
  const all = d.bases.map((b) => b.name)
  const terms = names.map((n) => uniqueRegex([n], all.filter((x) => x !== n && !names.includes(x))))
  return join(anyOf(terms), rarityTerm(d, o.rarity, ['magic', 'rare']))
}

export { modKey }
