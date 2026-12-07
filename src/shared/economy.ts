import { tr } from './i18n'
// Economía: valor de los objetos que el jugador tiene en pestañas públicas (lo que ve trade por su cuenta).
// PoE2 no da el alijo a herramientas externas, así que se buscan en trade los objetos de la cuenta y se valoran:
// moneda y similares con poe.ninja; únicos, raros y el resto con una búsqueda de objetos parecidos en trade.
// Puro y sin dependencias para poder testearlo.

export type ValueSource = 'ninja' | 'trade' | 'none'

export interface EcoItem {
  id: string
  /** Pestaña pública donde está. */
  tab: string
  name: string
  typeLine: string
  baseType: string
  rarity: 'Normal' | 'Magic' | 'Rare' | 'Unique' | 'Gem' | 'Currency' | 'Other'
  stack: number
  ilvl: number
  corrupted: boolean
  icon?: string
  /** Mods explícitos con su id de trade y valor medio, para buscar parecidos. */
  mods: { id: string; text: string; value?: number }[]
  /** Nivel de gema o tier de waystone, si lo tiene. */
  level?: number
  tier?: number
  /** Todas las líneas de mods para el tooltip (implícitos, runas, explícitos…). */
  lines?: ModLine[]
  /** Precio que tienes puesto en la pestaña (no se usa para valorar). */
  listed?: { amount: number; currency: string }
  /** Posición en la pestaña (en las especiales es la casilla fija de ese objeto). */
  x?: number
  y?: number
}

export type ModKind = 'implicit' | 'enchant' | 'rune' | 'explicit' | 'fractured' | 'desecrated' | 'crafted'
export interface ModLine {
  text: string
  kind: ModKind
  /** Prefijo o sufijo y tier, si trade lo da ("P9" -> prefix, 9). */
  affix?: 'prefix' | 'suffix'
  tier?: number
}

/** Un anuncio parecido de trade, para enseñar de dónde sale el precio. */
export interface Comparable {
  id: string
  name: string
  ilvl: number
  corrupted: boolean
  price?: { amount: number; currency: string }
  /** Precio por unidad en exaltadas. */
  ex?: number
  /** Es tuyo: no cuenta para el precio. */
  own: boolean
  /** Es exactamente el mismo objeto que valoras. */
  same: boolean
  /** Cuántos de los mods del objeto valorado tiene (con el valor que sea). */
  matched: number
  /** Entra en la mediana. */
  used: boolean
  lines: ModLine[]
  indexed?: string
}

export interface Valuation {
  /** Valor de una unidad en exaltadas. */
  unit: number
  source: ValueSource
  /** Nº de anuncios comparables (trade). */
  samples?: number
  /** Total de resultados de la búsqueda y los primeros anuncios (para el tooltip). */
  found?: number
  comparables?: Comparable[]
  at: number
}

export interface ValuedItem extends EcoItem {
  value?: Valuation
}

const RARITY: Record<number, EcoItem['rarity']> = { 0: 'Normal', 1: 'Magic', 2: 'Rare', 3: 'Unique', 4: 'Gem', 5: 'Currency' }

/** Quita el marcado de la web: "[Evasion] Rating" / "[Dexterity|Dexterity]" -> texto visible. */
export function plainText(s: string): string {
  return s.replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\]/g, '$1')
}

function numProp(props: any[] | undefined, name: string): number | undefined {
  const p = props?.find((x) => x?.name === name)
  const v = p?.values?.[0]?.[0]
  const n = v != null ? parseFloat(String(v).replace(/[^\d.-]/g, '')) : NaN
  return Number.isFinite(n) ? n : undefined
}

const MOD_FIELDS: [string, ModKind][] = [
  ['enchantMods', 'enchant'],
  ['implicitMods', 'implicit'],
  ['runeMods', 'rune'],
  ['fracturedMods', 'fractured'],
  ['explicitMods', 'explicit'],
  ['desecratedMods', 'desecrated'],
  ['craftedMods', 'crafted'],
]

/** Líneas de mods de un objeto de trade (pueden venir como texto o como objeto con description). */
export function modLines(it: any): ModLine[] {
  const out: ModLine[] = []
  for (const [field, kind] of MOD_FIELDS) {
    for (const m of it?.[field] ?? []) {
      const text = plainText(typeof m === 'string' ? m : (m?.description ?? ''))
      // Trade da el tier como "P9" (prefijo) o "S8" (sufijo).
      const tag = /^([PS])(\d+)$/.exec(String(m?.mods?.[0]?.tier ?? ''))
      const extra = tag ? { affix: tag[1] === 'P' ? ('prefix' as const) : ('suffix' as const), tier: Number(tag[2]) } : {}
      if (text) for (const t of text.split('\n')) out.push({ text: t, kind, ...extra })
    }
  }
  return out
}

/** "explicit.stat_123" / "stat.fractured.stat_123" -> "stat_123", para comparar mods sin importar su origen. */
const statKey = (id: string) => id.replace(/^.*\.(stat_\d+)$/, '$1')

/** Ids de stat de los mods explícitos (y fracturados/desecrados) de un objeto de trade. */
function statKeys(it: any): Set<string> {
  const keys = new Set<string>()
  for (const f of ['explicitMods', 'fracturedMods', 'desecratedMods']) for (const m of it?.[f] ?? []) if (m?.hash) keys.add(statKey(String(m.hash)))
  return keys
}

/** Resultado de /fetch de trade -> objeto de la economía. */
export function fromTrade(r: any): EcoItem | null {
  const it = r?.item
  if (!it) return null
  const mods: EcoItem['mods'] = []
  for (const m of [...(it.explicitMods ?? []), ...(it.fracturedMods ?? []), ...(it.desecratedMods ?? [])]) {
    if (!m || typeof m !== 'object' || !m.hash) continue
    const text = plainText(m.description ?? '')
    const nums = (text.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
    mods.push({
      id: String(m.hash).replace(/^stat\./, ''),
      text,
      value: nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : undefined,
    })
  }
  return {
    id: it.id ?? r.id,
    tab: r.listing?.stash?.name ?? '?',
    name: it.name ?? '',
    typeLine: it.typeLine ?? '',
    baseType: it.baseType ?? it.typeLine ?? '',
    rarity: RARITY[it.frameType] ?? (it.rarity as EcoItem['rarity']) ?? 'Other',
    stack: it.stackSize ?? 1,
    ilvl: it.ilvl ?? 0,
    corrupted: !!it.corrupted,
    icon: it.icon,
    mods,
    lines: modLines(it),
    listed: r.listing?.price?.amount ? { amount: r.listing.price.amount, currency: r.listing.price.currency } : undefined,
    level: numProp(it.properties, 'Level'),
    tier: numProp(it.properties, 'Waystone Tier'),
    x: r.listing?.stash?.x,
    y: r.listing?.stash?.y,
  }
}

// ---------------------------------------------------------------- tipo de pestaña
export type TabKind =
  | 'premium' | 'quad' | 'currency' | 'essence' | 'fragment' | 'map' | 'delirium' | 'breach'
  | 'ritual' | 'expedition' | 'socketable' | 'abyss' | 'relic'

export const TAB_KIND_LABEL: Record<TabKind, string> = {
  premium: tr('Pestaña prémium'), quad: tr('Pestaña cuádruple'), currency: tr('Pestaña de moneda'), essence: tr('Pestaña de esencias'),
  fragment: tr('Pestaña de fragmentos'), map: tr('Pestaña de mapas'), delirium: tr('Pestaña de delirio'), breach: tr('Pestaña de brecha'),
  ritual: tr('Pestaña de ritual'), expedition: tr('Pestaña de expedición'), socketable: tr('Pestaña de engarzables'), abyss: tr('Pestaña abisal'),
  relic: tr('Pestaña de reliquias'),
}

/** Categoría de poe.ninja -> pestaña especial donde va ese objeto. */
const NINJA_TAB: Record<string, TabKind> = {
  Currency: 'currency', Fragments: 'fragment', Abyss: 'abyss', Essences: 'essence', SoulCores: 'socketable',
  Idols: 'socketable', Runes: 'socketable', Ritual: 'ritual', Expedition: 'expedition', Delirium: 'delirium', Breach: 'breach',
}

/** Pestaña especial a la que pertenece un objeto, si tiene una. */
export function itemTabKind(i: EcoItem, categories: Record<string, string>): TabKind | undefined {
  if (i.rarity === 'Rare' || i.rarity === 'Unique' || i.rarity === 'Magic') {
    if (/Relic/.test(i.baseType)) return 'relic'
    return /Waystone/.test(i.baseType) ? 'map' : undefined
  }
  if (i.tier != null || /Waystone/.test(i.typeLine)) return 'map'
  if (/Relic/.test(i.typeLine)) return 'relic'
  const cat = categories[i.typeLine] ?? categories[i.baseType]
  return cat ? NINJA_TAB[cat] : undefined
}

/**
 * Tipo de una pestaña a partir de lo que tiene: trade no lo dice, solo el nombre y la posición de cada objeto.
 * Si casi todo es de una pestaña especial (moneda, esencias, runas…), es esa; si algo está más allá de la
 * casilla 12, es cuádruple; si no, prémium.
 */
export function tabKind(items: EcoItem[], categories: Record<string, string>): TabKind {
  if (!items.length) return 'premium'
  const count = new Map<TabKind, number>()
  for (const i of items) {
    const k = itemTabKind(i, categories)
    if (k) count.set(k, (count.get(k) ?? 0) + 1)
  }
  const [best, n] = [...count].sort((a, b) => b[1] - a[1])[0] ?? []
  if (best && n! >= Math.max(1, Math.ceil(items.length * 0.9))) return best
  return items.some((i) => (i.x ?? 0) >= 12 || (i.y ?? 0) >= 12) ? 'quad' : 'premium'
}

/** Nombre que se busca en poe.ninja (gemas sin tallar llevan el nivel en el nombre). */
export function ninjaKey(i: EcoItem): string {
  if (/^Uncut /.test(i.typeLine) && i.level) return `${i.typeLine} (Level ${i.level})`
  return i.typeLine
}

/** Precio de poe.ninja por unidad (exaltadas) o undefined si no lo tiene. Los únicos y raros nunca. */
export function ninjaValue(i: EcoItem, prices: Record<string, number>): number | undefined {
  if (i.rarity === 'Rare' || i.rarity === 'Unique' || i.rarity === 'Magic') return undefined
  const p = prices[ninjaKey(i)]
  return p > 0 ? p : undefined
}

/** Búsqueda de objetos parecidos para valorar uno en trade (sin pedir dinero al servidor: solo la consulta). */
export function similarQuery(i: EcoItem): Record<string, unknown> {
  const query: Record<string, any> = { status: { option: 'any' }, filters: {}, stats: [] }
  const misc: Record<string, unknown> = { corrupted: { option: i.corrupted ? 'true' : 'false' } }
  if (i.rarity === 'Unique') {
    if (i.name) query.name = i.name
    query.type = i.baseType
    query.filters.type_filters = { filters: { rarity: { option: 'unique' } } }
  } else if (i.rarity === 'Rare') {
    query.type = i.baseType
    query.filters.type_filters = { filters: { rarity: { option: 'nonunique' } } }
    const mods = i.mods.filter((m) => m.id.startsWith('explicit.') || m.id.startsWith('fractured.') || m.id.startsWith('desecrated.'))
    if (mods.length) {
      // Basta con que coincidan casi todos los mods (n-1) con al menos el 85 % del valor: si se piden todos casi nunca hay parecidos.
      query.stats.push({
        type: 'count',
        value: { min: mods.length >= 3 ? mods.length - 1 : mods.length },
        filters: mods.map((m) => ({
          id: m.id.replace(/^(fractured|desecrated)\./, 'explicit.'),
          value: m.value != null ? { min: m.value >= 0 ? Math.floor(m.value * 0.85) : Math.ceil(m.value * 1.15) } : {},
        })),
      })
    }
  } else {
    query.type = i.typeLine || i.baseType
    if (i.level) misc.gem_level = { min: i.level, max: i.level }
    if (i.tier) query.filters.map_filters = { filters: { map_tier: { min: i.tier, max: i.tier } } }
  }
  query.filters.misc_filters = { filters: misc }
  if (!query.stats.length) delete query.stats
  return { query, sort: { price: 'asc' } }
}

/** Ids de moneda de trade -> nombre en poe.ninja. */
const CURRENCY_NAME: Record<string, string> = {
  exalted: 'Exalted Orb',
  divine: 'Divine Orb',
  chaos: 'Chaos Orb',
  alch: 'Orb of Alchemy',
  regal: 'Regal Orb',
  vaal: 'Vaal Orb',
  annul: 'Orb of Annulment',
  aug: 'Orb of Augmentation',
  transmute: 'Orb of Transmutation',
  chance: 'Orb of Chance',
  mirror: 'Mirror of Kalandra',
  gcp: "Gemcutter's Prism",
  bauble: "Glassblower's Bauble",
  artificers: "Artificer's Orb",
  fracturing: 'Fracturing Orb',
}

/** Precio de un anuncio en exaltadas (undefined si la moneda no tiene precio conocido). */
export function toExalted(price: { amount: number; currency: string } | undefined, prices: Record<string, number>): number | undefined {
  if (!price?.amount) return undefined
  if (price.currency === 'exalted') return price.amount
  const rate = prices[CURRENCY_NAME[price.currency] ?? price.currency]
  return rate ? price.amount * rate : undefined
}

/** Estimación a partir de los anuncios parecidos (sin los tuyos): mediana de los 5 más baratos. */
export function estimateFromListings(results: any[], ownAccount: string, prices: Record<string, number>): { unit: number; samples: number } | undefined {
  const own = ownAccount.toLowerCase()
  const vals = (results ?? [])
    .filter((r) => r && (r.listing?.account?.name ?? '').toLowerCase() !== own)
    .map((r) => {
      const ex = toExalted(r.listing?.price, prices)
      const stack = r.item?.stackSize ?? 1
      // El precio de las pilas puede ser por la pila entera o por unidad: trade lo da por la pila.
      return ex != null ? ex / Math.max(1, stack) : undefined
    })
    .filter((v): v is number => v != null && v > 0)
    .sort((a, b) => a - b)
  if (!vals.length) return undefined
  const top = vals.slice(0, 5)
  return { unit: top[Math.floor((top.length - 1) / 2)], samples: vals.length }
}

/** Anuncios de la búsqueda de parecidos, marcando los tuyos, el mismo objeto y los que entran en la mediana. */
export function comparables(results: any[], item: EcoItem, ownAccount: string, prices: Record<string, number>): Comparable[] {
  const own = ownAccount.toLowerCase()
  const mine = new Set(item.mods.map((m) => statKey(m.id)))
  const list: Comparable[] = (results ?? []).filter(Boolean).map((r) => {
    const it = r.item ?? {}
    const ex = toExalted(r.listing?.price, prices)
    const keys = statKeys(it)
    return {
      id: r.id ?? it.id,
      name: [it.name, it.typeLine].filter(Boolean).join(' '),
      ilvl: it.ilvl ?? 0,
      corrupted: !!it.corrupted,
      price: r.listing?.price ? { amount: r.listing.price.amount, currency: r.listing.price.currency } : undefined,
      ex: ex != null ? ex / Math.max(1, it.stackSize ?? 1) : undefined,
      own: (r.listing?.account?.name ?? '').toLowerCase() === own,
      same: (it.id ?? r.id) === item.id,
      matched: [...mine].filter((k) => keys.has(k)).length,
      used: false,
      lines: modLines(it),
      indexed: r.listing?.indexed,
    }
  })
  // Los mismos que usa estimateFromListings: los 5 más baratos que no son tuyos.
  list
    .filter((c) => !c.own && c.ex != null && c.ex > 0)
    .sort((a, b) => a.ex! - b.ex!)
    .slice(0, 5)
    .forEach((c) => (c.used = true))
  return list
}

/** Valor total del objeto (unidad × pila). */
export const totalOf = (i: ValuedItem) => (i.value?.unit ?? 0) * i.stack

export interface TabSummary {
  tab: string
  total: number
  items: number
  unpriced: number
}

export function summarise(items: ValuedItem[]) {
  const tabs = new Map<string, TabSummary>()
  let total = 0
  let unpriced = 0
  for (const i of items) {
    const v = totalOf(i)
    const t = tabs.get(i.tab) ?? { tab: i.tab, total: 0, items: 0, unpriced: 0 }
    t.items++
    t.total += v
    if (!i.value || i.value.source === 'none') {
      t.unpriced++
      unpriced++
    }
    total += v
    tabs.set(i.tab, t)
  }
  return { total, unpriced, tabs: [...tabs.values()].sort((a, b) => b.total - a.total) }
}

export interface Snapshot {
  at: number
  /** Exaltadas */
  total: number
  /** Exaltadas por divina en ese momento, para mostrarlo también en divinas. */
  divine: number
  tabs: Record<string, number>
}

/** Ganancia por hora entre la primera y la última instantánea de la ventana (por defecto, últimas 24 h). */
export function profitPerHour(snaps: Snapshot[], windowMs = 24 * 3600_000): number | undefined {
  if (snaps.length < 2) return undefined
  const last = snaps[snaps.length - 1]
  const first = snaps.find((s) => s.at >= last.at - windowMs) ?? snaps[0]
  const hours = (last.at - first.at) / 3600_000
  if (first === last || hours < 0.05) return undefined
  return (last.total - first.total) / hours
}

/** Formato corto: 1.2k, 35, 0.4 */
export function fmtEx(n: number): string {
  const a = Math.abs(n)
  if (a >= 10_000) return `${(n / 1000).toFixed(0)}k`
  if (a >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
  if (a >= 100) return n.toFixed(0)
  if (a >= 10) return n.toFixed(1).replace(/\.0$/, '')
  return n.toFixed(2).replace(/\.?0+$/, '') || '0'
}

/** Búsqueda de los objetos de una cuenta (opcionalmente de una categoría). */
export function accountQuery(account: string, category?: string, sort: 'asc' | 'desc' = 'desc'): Record<string, unknown> {
  const filters: Record<string, any> = { trade_filters: { filters: { account: { input: account } } } }
  if (category) filters.type_filters = { filters: { category: { option: category } } }
  return { query: { status: { option: 'any' }, filters }, sort: { price: sort } }
}

/** Trade devuelve como mucho 100 resultados por búsqueda: si hay más, se parte por categorías. */
export const CATEGORY_BUCKETS: { id: string; sub?: string[] }[] = [
  { id: 'currency', sub: ['currency.omen', 'currency.socketable', 'currency.rune', 'currency.soulcore', 'currency.idol'] },
  { id: 'map', sub: ['map.waystone', 'map.fragment', 'map.tablet', 'map.breachstone', 'map.bosskey', 'map.logbook', 'map.barya', 'map.ultimatum'] },
  { id: 'gem', sub: ['gem.activegem', 'gem.supportgem', 'gem.metagem'] },
  { id: 'weapon' },
  { id: 'armour', sub: ['armour.helmet', 'armour.chest', 'armour.gloves', 'armour.boots', 'armour.quiver', 'armour.shield', 'armour.focus', 'armour.buckler'] },
  { id: 'accessory', sub: ['accessory.amulet', 'accessory.belt', 'accessory.ring'] },
  { id: 'jewel' },
  { id: 'flask' },
  { id: 'card' },
  { id: 'sanctum.relic' },
]

/** "Nombre#1234" (también acepta "Nombre-1234" de la URL del perfil). */
export function normalizeAccount(v: string): string {
  let s = v.trim()
  try {
    s = decodeURIComponent(s)
  } catch {}
  return s.replace(/-(\d{4})$/, '#$1')
}
export const validAccount = (v: string) => /^[^#\s]{2,}#\d{4}$/.test(normalizeAccount(v))
