// Construcción de consultas para la API oficial de trade2 de pathofexile.com.
// Los IDs de stats se descargan en tiempo de ejecución (/api/trade2/data/stats),
// así no hay que mantener una base de datos propia de mods.

import type { ModSource, ParsedItem, ParsedMod } from './itemParser'
import { inProperties, pseudos, PROP_GROUP, type PropFilter } from './priceCheck'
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
      enabled: p.parts.some((x) => searched(x.mod)),
      min: p.noMin ? undefined : defaultMin(p.total),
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
  if (item.rarity === 'Unique') for (const r of [...pseudoRows, ...modRows]) r.enabled = false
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
  if (preset === 'reset') f.min = defaultMin(f.value)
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
  Jewels: 'jewel',
  Waystones: 'map.waystone',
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
  }
  return misc
}

export interface TradeQueryOptions {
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
  } else if (opts.useBaseType && item.baseType && item.rarity !== 'Magic') {
    query.type = item.baseType
  }

  const category = CATEGORY_BY_CLASS[item.itemClass]
  if (category && !query.type) {
    query.filters.type_filters = { filters: { category: { option: category } } }
  }
  if (item.rarity === 'Unique') {
    query.filters.type_filters ??= { filters: {} }
    query.filters.type_filters.filters.rarity = { option: 'unique' }
  }

  const misc: Record<string, unknown> = {}
  for (const [id, v] of Object.entries(opts.misc ?? {})) if (v !== 'any') misc[id] = { option: v }
  if (item.gemLevel) misc.gem_level = { min: item.gemLevel }
  if (Object.keys(misc).length) query.filters.misc_filters = { filters: misc }

  // Propiedades: nivel y calidad van en type_filters; DPS, defensas y engarces en equipment_filters.
  for (const p of opts.props ?? []) {
    if (!p.enabled || (p.min == null && p.max == null)) continue
    const group = PROP_GROUP[p.key]
    query.filters[group] ??= { filters: {} }
    query.filters[group].filters[p.key] = { ...(p.min != null ? { min: p.min } : {}), ...(p.max != null ? { max: p.max } : {}) }
  }

  if (item.waystoneTier) {
    query.filters.map_filters = { filters: { map_tier: { min: item.waystoneTier, max: item.waystoneTier } } }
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
