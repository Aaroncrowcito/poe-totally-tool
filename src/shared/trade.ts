// Construcción de consultas para la API oficial de trade2 de pathofexile.com.
// Los IDs de stats se descargan en tiempo de ejecución (/api/trade2/data/stats),
// así no hay que mantener una base de datos propia de mods.

import type { ModSource, ParsedItem, ParsedMod } from './itemParser'
import { inProperties, isTablet, isWaystone, pseudos, PROP_GROUP, USES_ID, type PropFilter, type PropKey } from './priceCheck'
import type { GameId } from './games'
import { tr } from './i18n'

export interface TradeStatEntry {
  id: string
  text: string
  type: string
}
export interface TradeStatGroup {
  id: string
  label: string
  entries: TradeStatEntry[]
}
export interface TradeStaticEntry {
  id: string
  text: string
  image?: string
}
export interface TradeStaticGroup {
  id: string
  label: string | null
  entries: TradeStaticEntry[]
}

/** Lista de objetos de trade (/data/items): bases y únicos con su base. */
export interface TradeItemGroup {
  id: string
  entries: { type: string; name?: string; flags?: { unique?: boolean } }[]
}
export interface ItemIndex {
  /** Bases, de la más larga a la más corta. */
  bases: string[]
  /** Base -> nombres de los únicos que la usan. */
  uniques: Map<string, string[]>
}

export function buildItemIndex(groups: TradeItemGroup[]): ItemIndex {
  const bases = new Set<string>()
  const uniques = new Map<string, string[]>()
  for (const g of groups) {
    for (const e of g.entries) {
      if (!e.name) bases.add(e.type)
      else if (e.flags?.unique) uniques.set(e.type, [...new Set([...(uniques.get(e.type) ?? []), e.name])])
    }
  }
  return { bases: [...bases].sort((a, b) => b.length - a.length), uniques }
}

/** Base que hay dentro de un nombre: "Teeming Overseer Tablet" -> "Overseer Tablet". */
export function resolveBase(name: string, index: ItemIndex): string | undefined {
  const text = ` ${name} `
  return index.bases.find((b) => text.includes(` ${b} `))
}

/** Completa el objeto con los datos de trade: su base real y los mods sin números que el parser no puede distinguir del texto. */
export function completeItem(item: ParsedItem, items: ItemIndex | null, stats: StatIndex | null): ParsedItem {
  const out = { ...item, mods: [...item.mods] }
  if (items && (item.rarity === 'Normal' || item.rarity === 'Magic' || item.unidentified)) {
    const base = resolveBase(item.baseType, items)
    if (base) Object.assign(out, { baseType: base, baseKnown: true })
  }
  if (stats) for (const m of item.loose ?? []) if (findStat(stats, m, item.itemClass)) out.mods.push(m)
  return out
}

/** Únicos que puede ser uno sin identificar. */
export const possibleUniques = (item: ParsedItem, items: ItemIndex): string[] =>
  item.rarity === 'Unique' && item.unidentified ? (items.uniques.get(item.baseType) ?? []) : []

/** Índice "plantilla de texto" -> entradas de stat, separado por tipo de origen. */
export type StatIndex = Map<string, TradeStatEntry[]>

export function normaliseStatText(text: string): string {
  return text
    .replace(/−/g, '-')
    .replace(/[+-]?#/g, '+#')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/** Trade escribe algunos mods en singular y sin "#" ("for 1 second", "an additional Shrine"). */
const SINGULAR = /\b(?:1|an additional)\b/i
/** Texto sin distinguir singular y plural, con "1" y "an additional" como número. */
const looseStatText = (text: string) =>
  normaliseStatText(text.replace(/\ban additional\b/gi, '# additional').replace(/\b1\b/g, '#'))
    .replace(/\b([a-z]+)ies\b/g, '$1y')
    .replace(/\b([a-z]+(?:ch|sh|x|ss))es\b/g, '$1')
    .replace(/\b([a-z]{2,}[^s\W])s\b/g, '$1')

export function buildStatIndex(groups: TradeStatGroup[]): StatIndex {
  const index: StatIndex = new Map()
  for (const group of groups) {
    for (const entry of group.entries) {
      // Algunas entradas tienen varias líneas (mods híbridos); se indexa cada una.
      for (const line of entry.text.split('\n')) {
        const key = `${entry.type}|${normaliseStatText(line.replace(/\s*\(Local\)$/i, ''))}`
        const list = index.get(key) ?? []
        list.push(entry)
        index.set(key, list)
        if (SINGULAR.test(line)) {
          const loose = `~${entry.type}|${looseStatText(line)}`
          index.set(loose, [...(index.get(loose) ?? []), entry])
        }
      }
    }
  }
  return index
}

const LOCAL_CLASSES =
  /Armour|Helmet|Gloves|Boots|Shield|Foci|Bow|Crossbow|Wand|Staff|Staves|Sceptre|Mace|Spear|Claw|Dagger|Sword|Flail|Axe|Quiver/i

export function findStat(
  index: StatIndex,
  mod: ParsedMod,
  itemClass: string,
): TradeStatEntry | undefined {
  // Trade llama "augment" a las runas.
  const tryTypes: string[] = [mod.source === 'rune' ? 'augment' : mod.source]
  if (mod.source === 'fractured' || mod.source === 'desecrated') tryTypes.push('explicit')
  for (const type of tryTypes) {
    const candidates = index.get(`${type}|${normaliseStatText(mod.template)}`)
    if (!candidates?.length) continue
    if (candidates.length === 1) return candidates[0]
    const wantsLocal = LOCAL_CLASSES.test(itemClass)
    return (
      candidates.find((c) => /\(Local\)/i.test(c.text) === wantsLocal) ?? candidates[0]
    )
  }
  // "for 5 seconds" es en trade "for 1 second". Si encajan varios stats distintos, no se adivina.
  for (const type of mod.values.length ? tryTypes : []) {
    const found = index.get(`~${type}|${looseStatText(mod.template)}`)
    if (found && new Set(found.map((c) => c.id)).size === 1) return found[0]
  }
  return undefined
}

export interface StatFilterDraft {
  /** Mod del objeto (los pseudos no tienen). */
  mod?: ParsedMod
  /** Texto que se enseña. */
  label: string
  stat?: { id: string; text: string; type: string }
  enabled: boolean
  min?: number
  max?: number
  /** Valor del objeto: media de los números del mod o total del pseudo. */
  value?: number
  /** Mínimo del tier (con Ctrl+Alt+C); en los pseudos, la suma de los mínimos. */
  tierMin?: number
  pseudo?: boolean
  /** El pseudo solo exige que exista (sin mínimo). */
  noMin?: boolean
  /** Línea que ya cuenta dentro de un pseudo, del DPS o de las defensas. */
  foldedInto?: string
  /** Se ha quitado solo para encontrar más anuncios. */
  dropped?: boolean
  /**
   * "reduced" buscado como "increased" en negativo: el límite va en max (-22 = "al menos 22 % reduced").
   * value y tierMin siguen en positivo, como en el objeto.
   */
  invert?: boolean
}

const OPPOSITE: [RegExp, string][] = [
  [/\breduced\b/, 'increased'],
  [/\bincreased\b/, 'reduced'],
  [/\bless\b/, 'more'],
  [/\bmore\b/, 'less'],
]
/** Plantilla con la palabra contraria (reduced <-> increased, less <-> more), si la tiene. */
export function invertedTemplate(template: string): string | undefined {
  for (const [re, to] of OPPOSITE) if (re.test(template)) return template.replace(re, to)
  return undefined
}
/** Límite (en negativo) para una línea invertida: el 90 % de su valor. */
const invertedLimit = (v: number | undefined) => (v == null ? undefined : -Math.floor(v * 0.9))

const avgOf = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length

/** Por defecto se pide como mínimo el 90 % del valor que tiene el objeto (nunca un máximo). */
export function defaultMin(mod: ParsedMod | number): number | undefined {
  const avg = typeof mod === 'number' ? mod : mod.values.length ? avgOf(mod.values) : NaN
  const min = avg >= 0 ? Math.floor(avg * 0.9) : Math.ceil(avg * 1.1)
  return Number.isFinite(min) ? min : undefined
}

/** Mínimo del tier de un mod, si Ctrl+Alt+C trae los rangos. */
export function tierMinOf(mod: ParsedMod): number | undefined {
  if (!mod.ranges || mod.ranges.some((r) => !r)) return undefined
  return avgOf(mod.ranges.map((r) => Math.min(r![0], r![1])))
}

const roundDown = (n: number) => Math.floor(n * 10) / 10

export function draftStatFilters(
  item: ParsedItem,
  index: StatIndex | null,
): StatFilterDraft[] {
  const ps = pseudos(item.mods)
  const folded = new Map<ParsedMod, string>()
  for (const p of ps) for (const part of p.parts) folded.set(part.mod, p.label)
  for (const m of item.mods) {
    const inside = inProperties(item, m)
    if (inside && !folded.has(m)) folded.set(m, inside === 'dps' ? 'DPS' : tr('Defensas'))
  }
  const searched = (m: ParsedMod) => m.source !== 'implicit' && m.source !== 'enchant'

  const pseudoRows: StatFilterDraft[] = ps.map((p) => {
    const mins = p.parts.map((x) => (tierMinOf(x.mod) ?? NaN) * x.weight)
    const tierMin = mins.every(Number.isFinite) ? mins.reduce((a, b) => a + b, 0) : undefined
    return {
      label: p.noMin ? p.label : `${p.label}: ${roundDown(p.total)}`,
      stat: { id: p.id, text: p.label, type: 'pseudo' },
      pseudo: true,
      noMin: p.noMin,
      value: p.total,
      tierMin,
      // Se activa si alguna de sus líneas no viene de la base (implícitos).
      enabled: p.id === USES_ID || p.parts.some((x) => searched(x.mod)),
      // Los usos de una tablilla cuentan enteros.
      min: p.noMin ? undefined : p.id === USES_ID ? p.total : defaultMin(p.total),
    }
  })

  const modRows = item.mods.map((mod): StatFilterDraft => {
    let stat = index ? findStat(index, mod, item.itemClass) : undefined
    // "25% reduced X" en trade es "-25% increased X": se busca así, con el signo cambiado.
    let invert = false
    const swapped = invertedTemplate(mod.template)
    if (!stat && index && swapped) {
      stat = findStat(index, { ...mod, template: swapped }, item.itemClass)
      invert = !!stat
    }
    const into = folded.get(mod)
    const value = mod.values.length ? avgOf(mod.values) : undefined
    const row: StatFilterDraft = {
      mod,
      label: mod.text,
      stat,
      value,
      tierMin: tierMinOf(mod),
      foldedInto: into,
      // Los implícitos se desactivan por defecto: suelen venir de la base. Las plegadas, también.
      enabled: !!stat && !into && (mod.source === 'explicit' || mod.source === 'fractured' || mod.source === 'desecrated'),
      min: defaultMin(mod),
    }
    if (invert) {
      row.invert = true
      row.min = undefined
      row.max = invertedLimit(value)
    }
    return row
  })
  // Únicos: se busca por su nombre y los mods salen sin marcar (todos los del mismo único los tienen,
  // con otros valores): marcados por defecto dejaban fuera casi todos los anuncios. Se pueden marcar a mano.
  // La excepción son los mods que cada copia trae distintos (afinidades, pasivas asignadas…): ahí está el precio.
  if (item.rarity === 'Unique') {
    for (const r of [...pseudoRows, ...modRows]) {
      const option = !!r.stat?.id.includes('|') && ['explicit', 'fractured', 'desecrated'].includes(r.mod?.source ?? '')
      r.enabled = option || (r.stat?.id === USES_ID && isTablet(item))
    }
  }
  // Las waystones valen por su rareza, tamaño de grupos…, no por sus mods de peligro.
  if (isWaystone(item)) for (const r of [...pseudoRows, ...modRows]) r.enabled = false
  return [...pseudoRows, ...modRows]
}

export type Preset = 'tier' | 'exact' | 'reset'

/** Mínimos de un golpe: el del tier (Divine solo cambia dentro del tier), el valor exacto o los de por defecto. */
export function applyPreset(f: StatFilterDraft, preset: Preset) {
  if (f.noMin || f.value == null) return
  if (f.invert) {
    f.min = undefined
    const v = preset === 'reset' ? Math.floor(f.value * 0.9) : preset === 'exact' ? Math.floor(f.value) : Math.floor(f.tierMin ?? f.value * 0.9)
    f.max = -v
    return
  }
  f.max = undefined
  if (preset === 'reset') f.min = f.stat?.id === USES_ID ? f.value : defaultMin(f.value)
  else if (preset === 'exact') f.min = f.value >= 0 ? Math.floor(f.value) : Math.ceil(f.value)
  else f.min = f.tierMin != null ? Math.floor(f.tierMin) : defaultMin(f.value)
}

// Mapa aproximado Item Class -> categoría de trade2. Si una clase no está, la
// búsqueda se hace por base (type), que funciona igual de bien para raros.
export const CATEGORY_BY_CLASS: Record<string, string> = {
  Rings: 'accessory.ring',
  Amulets: 'accessory.amulet',
  Belts: 'accessory.belt',
  'Body Armours': 'armour.chest',
  Helmets: 'armour.helmet',
  Gloves: 'armour.gloves',
  Boots: 'armour.boots',
  Shields: 'armour.shield',
  Bucklers: 'armour.buckler',
  Foci: 'armour.focus',
  Quivers: 'armour.quiver',
  Bows: 'weapon.bow',
  Crossbows: 'weapon.crossbow',
  Wands: 'weapon.wand',
  Staves: 'weapon.staff',
  Quarterstaves: 'weapon.warstaff',
  Sceptres: 'weapon.sceptre',
  'One Hand Maces': 'weapon.onemace',
  'Two Hand Maces': 'weapon.twomace',
  Spears: 'weapon.spear',
  Flails: 'weapon.flail',
  'One Hand Axes': 'weapon.oneaxe',
  'Two Hand Axes': 'weapon.twoaxe',
  'One Hand Swords': 'weapon.onesword',
  'Two Hand Swords': 'weapon.twosword',
  Claws: 'weapon.claw',
  Daggers: 'weapon.dagger',
  Talismans: 'weapon.talisman',
  Jewels: 'jewel',
  Waystones: 'map.waystone',
  Tablet: 'map.tablet',
  Tablets: 'map.tablet',
  'Precursor Tablets': 'map.tablet',
  Charms: 'flask.charm',
  'Life Flasks': 'flask.life',
  'Mana Flasks': 'flask.mana',
  Relics: 'sanctum.relic',
}

/** Qué anuncios se miran. "securable" = compra instantánea (como el mercado del juego). */
export type ListingStatus = 'securable' | 'available' | 'online' | 'any'
export const LISTING_STATUS: { id: ListingStatus; label: string }[] = [
  { id: 'securable', label: tr('Compra instantánea') },
  { id: 'available', label: tr('Instantánea y en persona') },
  { id: 'online', label: tr('En persona (online)') },
  { id: 'any', label: tr('Todos (también viejos)') },
]

/** Filtros sí/no de trade: corrupto, fracturado… */
export type TriState = 'any' | 'true' | 'false'
export const MISC_FLAGS: { id: string; label: string }[] = [
  { id: 'identified', label: tr('Identificado') },
  { id: 'corrupted', label: tr('Corrupto') },
  { id: 'fractured_item', label: tr('Fracturado') },
  { id: 'desecrated', label: tr('Profanado') },
  { id: 'crafted', label: tr('Crafteado') },
  { id: 'sanctified', label: tr('Santificado') },
  { id: 'twice_corrupted', label: tr('Corrupto dos veces') },
  { id: 'mirrored', label: tr('Reflejado') },
]

/** Por defecto: corrupto y espejado como tu objeto (los corruptos baratos hunden el precio); el resto da igual. */
export function defaultMisc(item: ParsedItem): Record<string, TriState> {
  const misc: Record<string, TriState> = Object.fromEntries(MISC_FLAGS.map((f) => [f.id, 'any' as TriState]))
  if (item.rarity !== 'Currency' && item.rarity !== 'Gem') {
    misc.corrupted = item.corrupted ? 'true' : 'false'
    misc.mirrored = item.mirrored ? 'true' : 'false'
    if (item.unidentified) misc.identified = 'false'
    else if (item.rarity === 'Unique') misc.identified = 'true'
  }
  return misc
}

/** Rareza que se busca. Hay objetos que valen por ser normales o mágicos, así que por defecto es la del tuyo. */
export type RarityFilter = 'any' | 'normal' | 'magic' | 'rare' | 'nonunique' | 'unique'
export const RARITY_FILTERS: { id: RarityFilter; label: string }[] = [
  { id: 'any', label: tr('Cualquier rareza') },
  { id: 'normal', label: tr('Normal') },
  { id: 'magic', label: tr('Mágico') },
  { id: 'rare', label: tr('Raro') },
  { id: 'nonunique', label: tr('No único') },
  { id: 'unique', label: tr('Único') },
]
export function defaultRarity(item: ParsedItem): RarityFilter {
  const r = item.rarity.toLowerCase()
  return r === 'normal' || r === 'magic' || r === 'rare' || r === 'unique' ? r : 'any'
}

/** En PoE1 varios filtros están en otro grupo (y los engarces de runas no existen). */
const POE1_GROUP: Partial<Record<PropKey, string>> = {
  ilvl: 'misc_filters', quality: 'misc_filters', unidentified_tier: 'misc_filters',
  dps: 'weapon_filters', pdps: 'weapon_filters', edps: 'weapon_filters',
  ar: 'armour_filters', ev: 'armour_filters', es: 'armour_filters', ward: 'armour_filters',
}

export interface TradeQueryOptions {
  rarity?: RarityFilter
  game?: GameId
  status: ListingStatus
  useBaseType: boolean
  misc?: Record<string, TriState>
  props?: PropFilter[]
}

export function buildTradeQuery(
  item: ParsedItem,
  filters: StatFilterDraft[],
  opts: TradeQueryOptions,
): Record<string, unknown> {
  const query: Record<string, any> = {
    status: { option: opts.status },
    stats: [{ type: 'and', filters: [] as unknown[] }],
    filters: {},
  }

  if (item.rarity === 'Unique' && item.name && item.name !== item.baseType) {
    query.name = item.name
    query.type = item.baseType
  } else if (opts.useBaseType && item.baseType && (item.rarity !== 'Magic' || item.baseKnown)) {
    query.type = item.baseType
  }

  const category = CATEGORY_BY_CLASS[item.itemClass]
  if (category && !query.type) {
    query.filters.type_filters = { filters: { category: { option: category } } }
  }
  const rarity = opts.rarity ?? defaultRarity(item)
  if (rarity !== 'any') {
    query.filters.type_filters ??= { filters: {} }
    query.filters.type_filters.filters.rarity = { option: rarity }
  }
  // Un anuncio por vendedor: así diez iguales del mismo no llenan la lista.
  query.filters.trade_filters = { filters: { collapse: { option: 'true' } } }

  const misc: Record<string, unknown> = {}
  for (const [id, v] of Object.entries(opts.misc ?? {})) if (v !== 'any') misc[id] = { option: v }
  if (item.gemLevel) misc.gem_level = { min: item.gemLevel }
  if (Object.keys(misc).length) query.filters.misc_filters = { filters: misc }

  // Propiedades: nivel y calidad van en type_filters; DPS, defensas y engarces en equipment_filters.
  for (const p of opts.props ?? []) {
    if (!p.enabled || (p.min == null && p.max == null)) continue
    const group = opts.game === 'poe1' ? POE1_GROUP[p.key] : PROP_GROUP[p.key]
    if (!group) continue
    query.filters[group] ??= { filters: {} }
    query.filters[group].filters[p.key] = { ...(p.min != null ? { min: p.min } : {}), ...(p.max != null ? { max: p.max } : {}) }
  }

  if (item.waystoneTier) {
    query.filters.map_filters ??= { filters: {} }
    query.filters.map_filters.filters.map_tier = { min: item.waystoneTier, max: item.waystoneTier }
  }

  for (const f of filters) {
    if (!f.enabled || !f.stat) continue
    const value: Record<string, number> = {}
    if (f.min != null && Number.isFinite(f.min)) value.min = f.min
    if (f.max != null && Number.isFinite(f.max)) value.max = f.max
    query.stats[0].filters.push({ id: f.stat.id, value, disabled: false })
  }

  return { query, sort: { price: 'asc' } }
}

// ---- Respuestas ----

export interface TradeListing {
  id: string
  price?: { amount: number; currency: string }
  account: string
  indexed: string
  itemName: string
}

export function summariseFetch(result: any[]): TradeListing[] {
  return (result ?? [])
    .filter(Boolean)
    .map((r) => ({
      id: r.id,
      price: r.listing?.price
        ? { amount: r.listing.price.amount, currency: r.listing.price.currency }
        : undefined,
      account: r.listing?.account?.name ?? '?',
      indexed: r.listing?.indexed ?? '',
      itemName: [r.item?.name, r.item?.typeLine].filter(Boolean).join(' '),
    }))
}

/** Busca el id de exchange (p.ej. "exalted") de una moneda por su nombre visible. */
export function findStaticId(groups: TradeStaticGroup[], name: string): string | undefined {
  const target = name.trim().toLowerCase()
  for (const g of groups) {
    for (const e of g.entries) if (e.text.toLowerCase() === target) return e.id
  }
  return undefined
}

export interface ExchangeOffer {
  /** Cuánto pide el vendedor en la moneda de pago por cada 1 unidad del objeto. */
  ratio: number
  stock: number
  account: string
}

export function summariseExchange(result: Record<string, any> | any[]): ExchangeOffer[] {
  const rows = Array.isArray(result) ? result : Object.values(result ?? {})
  const offers: ExchangeOffer[] = []
  for (const r of rows) {
    for (const o of r?.listing?.offers ?? []) {
      const pay = o.exchange?.amount
      const get = o.item?.amount
      if (!pay || !get) continue
      offers.push({ ratio: pay / get, stock: o.item?.stock ?? 0, account: r.listing?.account?.name ?? '?' })
    }
  }
  return offers.sort((a, b) => a.ratio - b.ratio)
}
