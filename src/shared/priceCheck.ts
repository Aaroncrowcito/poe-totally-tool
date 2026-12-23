// Price check "por valor": suma resistencias, vida y atributos en pseudos de trade,
// usa el DPS y las defensas (al 20 % de calidad) en vez de cada línea local,
// y compara cada anuncio con tu objeto.

import { toTemplate, type ModSource, type ParsedItem, type ParsedMod } from './itemParser'
import { modLines, plainText, toExalted, type ModLine } from './economy'
import { tr } from './i18n'

// ---------- Pseudos ----------

const ELEMENTS = '(Fire|Cold|Lightning|Chaos)'
const RES_ONE = new RegExp(`^\\+#% to ${ELEMENTS} Resistance$`)
const RES_TWO = new RegExp(`^\\+#% to ${ELEMENTS} and ${ELEMENTS} Resistances$`)
const RES_ALL = /^\+#% to all Elemental Resistances$/
const ATTR = /^\+# to (Strength|Dexterity|Intelligence)(?: and (Strength|Dexterity|Intelligence))?$/
const ATTR_ALL = /^\+# to all Attributes$/
export const USES_ID = 'pseudo.pseudo_number_of_uses_remaining'

export interface PseudoPart {
  mod: ParsedMod
  /** Cuántas veces cuenta la línea (todas las elementales ×3, las dobles ×2). */
  weight: number
}
export interface Pseudo {
  id: string
  label: string
  total: number
  /** Se busca sin mínimo (solo exige que exista), como la resistencia al caos. */
  noMin?: boolean
  parts: PseudoPart[]
}

const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0)

/** Agrupa las líneas que trade suma en un pseudo. Sirve igual para tu objeto que para un anuncio. */
export function pseudos(mods: ParsedMod[]): Pseudo[] {
  const groups = new Map<string, Pseudo>()
  const add = (id: string, label: string, mod: ParsedMod, weight: number, noMin = false) => {
    const g = groups.get(id) ?? { id, label, total: 0, parts: [], noMin }
    g.total += (mod.values[0] ?? 0) * weight
    g.parts.push({ mod, weight })
    groups.set(id, g)
  }
  for (const m of mods) {
    const t = m.template
    let r: RegExpExecArray | null
    if (RES_ALL.test(t)) add('pseudo.pseudo_total_resistance', tr('Resistencias en total'), m, 3)
    else if ((r = RES_TWO.exec(t))) {
      add('pseudo.pseudo_total_resistance', tr('Resistencias en total'), m, 2)
      if (r[1] === 'Chaos' || r[2] === 'Chaos') add('pseudo.pseudo_total_chaos_resistance', tr('Tiene resistencia al caos'), m, 1, true)
    } else if ((r = RES_ONE.exec(t))) {
      add('pseudo.pseudo_total_resistance', tr('Resistencias en total'), m, 1)
      if (r[1] === 'Chaos') add('pseudo.pseudo_total_chaos_resistance', tr('Tiene resistencia al caos'), m, 1, true)
    } else if (t === '+# to maximum Life') add('pseudo.pseudo_total_life', tr('Vida en total'), m, 1)
    else if (t === '+# to maximum Mana') add('pseudo.pseudo_total_mana', tr('Maná en total'), m, 1)
    else if (/^# uses? remaining$/i.test(t)) add(USES_ID, tr('Usos restantes'), m, 1)
    else if (ATTR_ALL.test(t)) {
      for (const a of ['Strength', 'Dexterity', 'Intelligence']) add(`pseudo.pseudo_total_${a.toLowerCase()}`, ATTR_LABEL[a], m, 1)
    } else if ((r = ATTR.exec(t))) {
      for (const a of [r[1], r[2]].filter(Boolean)) add(`pseudo.pseudo_total_${a.toLowerCase()}`, ATTR_LABEL[a], m, 1)
    }
  }
  return [...groups.values()]
}
const ATTR_LABEL: Record<string, string> = { Strength: tr('Fuerza en total'), Dexterity: tr('Destreza en total'), Intelligence: tr('Inteligencia en total') }

// ---------- Propiedades (DPS, defensas, engarces…) ----------

export type MapProp = 'map_iir' | 'map_packsize' | 'map_rare_monsters' | 'map_magic_monsters' | 'map_bonus'
export type PropKey = MapProp | 'unidentified_tier' | 'ilvl' | 'quality' | 'rune_sockets' | 'dps' | 'pdps' | 'edps' | 'ar' | 'ev' | 'es' | 'ward'
export const PROP_GROUP: Record<PropKey, 'type_filters' | 'equipment_filters' | 'map_filters' | 'misc_filters'> = {
  map_iir: 'map_filters',
  map_packsize: 'map_filters',
  map_rare_monsters: 'map_filters',
  map_magic_monsters: 'map_filters',
  map_bonus: 'map_filters',
  unidentified_tier: 'misc_filters',
  ilvl: 'type_filters',
  quality: 'type_filters',
  rune_sockets: 'equipment_filters',
  dps: 'equipment_filters',
  pdps: 'equipment_filters',
  edps: 'equipment_filters',
  ar: 'equipment_filters',
  ev: 'equipment_filters',
  es: 'equipment_filters',
  ward: 'equipment_filters',
}
export const PROP_LABEL: Record<PropKey, string> = {
  map_iir: tr('Rareza de objetos'),
  map_packsize: tr('Tamaño de grupos'),
  map_rare_monsters: tr('Rareza de monstruos'),
  map_magic_monsters: tr('Efectividad de monstruos'),
  map_bonus: tr('Probabilidad de waystones'),
  unidentified_tier: tr('Tier sin identificar'),
  ilvl: tr('Nivel de objeto'),
  quality: tr('Calidad'),
  rune_sockets: tr('Engarces'),
  dps: tr('DPS total'),
  pdps: tr('DPS físico'),
  edps: tr('DPS elemental'),
  ar: tr('Armadura (al 20 %)'),
  ev: tr('Evasión (al 20 %)'),
  es: tr('Escudo de energía (al 20 %)'),
  ward: tr('Guarda rúnica (al 20 %)'),
}

const DEFENCE_PROP: Record<'ar' | 'ev' | 'es' | 'ward', { prop: string }> = {
  ar: { prop: 'Armour' },
  ev: { prop: 'Evasion Rating' },
  es: { prop: 'Energy Shield' },
  ward: { prop: 'Runic Ward' },
}

/** Lo que da valor a una waystone, con el nombre que le pone el juego. */
export const MAP_PROPS: Record<MapProp, string> = {
  map_iir: 'Item Rarity',
  map_packsize: 'Pack Size',
  map_rare_monsters: 'Monster Rarity',
  map_magic_monsters: 'Monster Effectiveness',
  map_bonus: 'Waystone Drop Chance',
}
export const isWaystone = (i: ParsedItem) => /^Waystones?$/.test(i.itemClass)
export const isTablet = (i: ParsedItem) => /^(Precursor )?Tablets?$/.test(i.itemClass)
/** Objetos que se craftean: su nivel decide qué mods pueden salir. */
const isGear = (i: ParsedItem) =>
  !isWaystone(i) && !isTablet(i) && /Rings|Amulets|Belts|Armours|Helmets|Gloves|Boots|Shields|Bucklers|Foci|Quivers|Bows|Wands|Staves|staves|Sceptres|Maces|Spears|Flails|Axes|Swords|Claws|Daggers|Talismans|Jewels/.test(i.itemClass)

/** Líneas locales que ya cuentan en el DPS del arma. */
const WEAPON_LOCAL = /^(Adds # to # (Physical|Fire|Cold|Lightning|Chaos) Damage|#% increased Physical Damage|#% increased Attack Speed)$/
/** Líneas locales que ya cuentan en las defensas de la armadura. */
const DEFENCE_LOCAL = /^(\+# to (maximum )?(Armour|Evasion Rating|Energy Shield|Runic Ward)|#% increased (Armour|Evasion Rating|Energy Shield|maximum Energy Shield|Runic Ward)( and (Armour|Evasion( Rating)?|Energy Shield))?)$/

export const isWeapon = (i: ParsedItem) => !!i.aps && !!i.damage
export const isArmour = (i: ParsedItem) =>
  /Body Armours|Helmets|Gloves|Boots|Shields|Bucklers|Foci/.test(i.itemClass) &&
  Object.values(DEFENCE_PROP).some((d) => (i.properties[d.prop] ?? 0) > 0)

/** La línea ya está dentro del DPS o de las defensas del objeto. */
export function inProperties(item: ParsedItem, mod: ParsedMod): 'dps' | 'def' | undefined {
  if (isWeapon(item) && WEAPON_LOCAL.test(mod.template)) return 'dps'
  if (isArmour(item) && DEFENCE_LOCAL.test(mod.template)) return 'def'
  return undefined
}

/** Valor al 20 % de calidad, como lo guarda trade. */
function atQuality20(value: number, quality: number): number {
  // La calidad multiplica aparte de los "increased": con 0 % de calidad, trade guarda justo ×1,2.
  if (quality >= 20) return value
  return (value * 120) / (100 + quality)
}

/** Propiedades del objeto que trade deja filtrar, ya calculadas. */
export function itemProps(item: ParsedItem): Partial<Record<PropKey, number>> {
  const out: Partial<Record<PropKey, number>> = {}
  if (item.itemLevel) out.ilvl = item.itemLevel
  if (item.quality) out.quality = item.quality
  if (item.sockets) out.rune_sockets = item.sockets
  if (item.unidentified && item.unidentifiedTier) out.unidentified_tier = item.unidentifiedTier
  if (isWaystone(item)) {
    for (const [k, name] of Object.entries(MAP_PROPS) as [MapProp, string][]) if (item.properties[name]) out[k] = item.properties[name]
    return out
  }
  const q = item.quality ?? 0
  if (isWeapon(item)) {
    const d = item.damage!
    const aps = item.aps!
    const phys = d.physical ? atQuality20(avg(d.physical), q) * aps : 0
    const ele = d.elemental.reduce((s, r) => s + avg(r), 0) * aps
    const chaos = d.chaos ? avg(d.chaos) * aps : 0
    out.dps = round1(phys + ele + chaos)
    if (phys) out.pdps = round1(phys)
    if (ele) out.edps = round1(ele)
  }
  for (const [k, d] of Object.entries(DEFENCE_PROP) as [keyof typeof DEFENCE_PROP, (typeof DEFENCE_PROP)['ar']][]) {
    const v = item.properties[d.prop]
    if (v) out[k] = Math.round(atQuality20(v, q))
  }
  return out
}
const round1 = (n: number) => Math.round(n * 10) / 10

export interface PropFilter {
  key: PropKey
  label: string
  value: number
  enabled: boolean
  min?: number
  max?: number
  /** Se ha quitado solo para encontrar más anuncios. */
  dropped?: boolean
}

/** Filtros de propiedades por defecto: engarces, DPS (armas) y defensas (armaduras) activados. */
export function draftPropFilters(item: ParsedItem): PropFilter[] {
  const props = itemProps(item)
  const order: PropKey[] = ['map_iir', 'map_packsize', 'map_rare_monsters', 'map_magic_monsters', 'map_bonus', 'dps', 'pdps', 'edps', 'ar', 'ev', 'es', 'ward', 'rune_sockets', 'ilvl', 'quality', 'unidentified_tier']
  // Una base normal o mágica se compra para craftear: importan el nivel, los engarces y la calidad de más.
  const base = (item.rarity === 'Normal' || item.rarity === 'Magic') && isGear(item)
  const unidUnique = item.rarity === 'Unique' && item.unidentified
  return order
    .filter((k) => props[k] != null)
    .map((k) => {
      const value = props[k]!
      const stat = k === 'dps' || (['ar', 'ev', 'es', 'ward'].includes(k) && isArmour(item))
      const on =
        k === 'rune_sockets' ||
        ['map_iir', 'map_packsize', 'map_rare_monsters', 'unidentified_tier'].includes(k) ||
        (k === 'ilvl' && base) ||
        (k === 'quality' && value > 20) ||
        // La defensa o el daño de una base normal son los de la base: ya se busca por ella.
        (stat && item.rarity !== 'Normal' && !unidUnique)
      return { key: k, label: PROP_LABEL[k], value, enabled: on, min: defaultPropMin(k, value) }
    })
}
export function defaultPropMin(k: PropKey, value: number): number {
  // Engarces, nivel y calidad: los del objeto. DPS y defensas: el 90 %.
  // Ningún mod pide más de 82: una base de nivel 84 vale lo que una de 82.
  if (k === 'ilvl') return Math.min(value, 82)
  return ['rune_sockets', 'quality', 'unidentified_tier'].includes(k) ? value : Math.floor(value * 0.9)
}

// ---------- Anuncios ----------

/** Un anuncio de trade convertido a "objeto parseado" para compararlo con el tuyo. */
export function listingAsItem(it: any): { mods: ParsedMod[]; props: Partial<Record<PropKey, number>> } {
  const mods: ParsedMod[] = modLines(it).map((l) => {
    const text = plainText(l.text).replace(/−/g, '-')
    const { template, values } = toTemplate(text)
    return { text, template, values, source: l.kind as ModSource }
  })
  const ext = it?.extended ?? {}
  const props: Partial<Record<PropKey, number>> = {}
  for (const k of ['dps', 'pdps', 'edps', 'ar', 'ev', 'es', 'ward'] as PropKey[]) if (typeof ext[k] === 'number' && ext[k] > 0) props[k] = ext[k]
  if (it?.ilvl) props.ilvl = it.ilvl
  for (const [k, name] of Object.entries(MAP_PROPS) as [MapProp, string][]) {
    const p = (it?.properties ?? []).find((x: any) => plainText(x?.name ?? '') === name)
    const v = parseFloat(String(p?.values?.[0]?.[0] ?? ''))
    if (v) props[k] = v
  }
  const quality = (it?.properties ?? []).find((p: any) => /Quality/.test(p?.name ?? ''))?.values?.[0]?.[0]
  if (quality) props.quality = parseFloat(String(quality).replace(/[^\d.]/g, ''))
  const sockets = Array.isArray(it?.sockets) ? it.sockets.length : 0
  if (sockets) props.rune_sockets = sockets
  return { mods, props }
}

export interface CompareRow {
  label: string
  mine: number
  theirs?: number
  /** Positivo: el tuyo es mejor. */
  diff?: number
}

const norm = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim()

/** Valor de un anuncio para cada filtro (pseudo, mod o propiedad) frente al tuyo. */
export function compareWith(
  listing: { mods: ParsedMod[]; props: Partial<Record<PropKey, number>> },
  rows: { label: string; mine: number; pseudoId?: string; template?: string; prop?: PropKey }[],
): CompareRow[] {
  const theirPseudos = new Map(pseudos(listing.mods).map((p) => [p.id, p.total]))
  return rows.map((r) => {
    let theirs: number | undefined
    if (r.pseudoId) theirs = theirPseudos.get(r.pseudoId)
    else if (r.prop) theirs = listing.props[r.prop]
    else if (r.template) {
      const m = listing.mods.find((x) => norm(x.template) === norm(r.template!))
      theirs = m ? avg(m.values) : undefined
    }
    return { label: r.label, mine: r.mine, theirs, diff: theirs != null ? round1(r.mine - theirs) : undefined }
  })
}

export interface PricedListing {
  id: string
  price?: { amount: number; currency: string }
  /** Precio en exaltadas (por unidad). */
  ex?: number
  account: string
  indexed: string
  itemName: string
  rarity: string
  ilvl?: number
  corrupted: boolean
  lines: ModLine[]
  parsed: ReturnType<typeof listingAsItem>
  own: boolean
  /** Entra en el precio sugerido. */
  used: boolean
  /** Muy por debajo del resto: price fix o una ganga. No cuenta para el precio. */
  suspect: boolean
}

const lowMedian = (v: number[]) => v[Math.floor((v.length - 1) / 2)]

/**
 * Cuántos de los más baratos se apartan por estar a menos de la mitad de la mediana de los 5 siguientes.
 * Como mucho 3, y siempre quedan al menos 4 para comparar.
 */
export function countSuspects(sorted: number[]): number {
  let n = 0
  for (let i = 0; i < 3 && sorted.length - i - 1 >= 4; i++) if (sorted[i] < 0.5 * lowMedian(sorted.slice(i + 1, i + 6))) n = i + 1
  return n
}

export function priceListings(results: any[], ownAccount: string, prices: Record<string, number>): PricedListing[] {
  const own = ownAccount.toLowerCase()
  const list: PricedListing[] = (results ?? []).filter(Boolean).map((r) => {
    const it = r.item ?? {}
    const ex = toExalted(r.listing?.price, prices)
    return {
      id: r.id,
      price: r.listing?.price ? { amount: r.listing.price.amount, currency: r.listing.price.currency } : undefined,
      ex: ex != null ? ex / Math.max(1, it.stackSize ?? 1) : undefined,
      account: r.listing?.account?.name ?? '?',
      indexed: r.listing?.indexed ?? '',
      itemName: [it.name, it.typeLine].filter(Boolean).join(' '),
      rarity: it.rarity ?? '',
      ilvl: it.ilvl,
      corrupted: !!it.corrupted,
      lines: modLines(it),
      parsed: listingAsItem(it),
      own: !!own && (r.listing?.account?.name ?? '').toLowerCase() === own,
      used: false,
      suspect: false,
    }
  })
  // De cada vendedor, solo su anuncio más barato: uno con diez iguales no puede fijar el precio.
  const sellers = new Set<string>()
  const valid = list
    .filter((l) => !l.own && l.ex != null && l.ex > 0)
    .sort((a, b) => a.ex! - b.ex!)
    .filter((l) => !sellers.has(l.account) && !!sellers.add(l.account))
  const suspects = countSuspects(valid.map((l) => l.ex!))
  valid.slice(0, suspects).forEach((l) => (l.suspect = true))
  valid.slice(suspects, suspects + 5).forEach((l) => (l.used = true))
  return list
}

export type Confidence = 'high' | 'medium' | 'low'
export interface Suggestion {
  /** Precio normal: mediana de los (hasta) 5 más baratos fiables. */
  ex: number
  /** Para vender rápido: el más barato fiable. */
  fast: number
  samples: number
  suspects: number
  confidence: Confidence
}

/** Precio sugerido con otros vendedores, y cuánto fiarse de él. */
export function suggestedPrice(list: PricedListing[], relaxed = 0): Suggestion | undefined {
  const used = list.filter((l) => l.used).map((l) => l.ex!).sort((a, b) => a - b)
  if (!used.length) return undefined
  const spread = used[used.length - 1] / used[0]
  const confidence: Confidence =
    used.length < 3 || spread > 3 || relaxed > 1 ? 'low' : used.length >= 5 && spread <= 1.6 && !relaxed ? 'high' : 'medium'
  return { ex: lowMedian(used), fast: used[0], samples: used.length, suspects: list.filter((l) => l.suspect).length, confidence }
}
