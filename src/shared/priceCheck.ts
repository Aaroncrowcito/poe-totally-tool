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

export type PropKey = 'ilvl' | 'quality' | 'rune_sockets' | 'dps' | 'pdps' | 'edps' | 'ar' | 'ev' | 'es' | 'ward'
export const PROP_GROUP: Record<PropKey, 'type_filters' | 'equipment_filters'> = {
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

const DEFENCE_PROP: Record<'ar' | 'ev' | 'es' | 'ward', { prop: string; word: RegExp }> = {
  ar: { prop: 'Armour', word: /Armour/ },
  ev: { prop: 'Evasion Rating', word: /Evasion/ },
  es: { prop: 'Energy Shield', word: /Energy Shield/ },
  ward: { prop: 'Runic Ward', word: /Ward/ },
}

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
function atQuality20(value: number, quality: number, increased: number): number {
  if (quality >= 20) return value
  return (value * (100 + increased + 20)) / (100 + increased + quality)
}

const increasedOf = (item: ParsedItem, word: RegExp) =>
  item.mods.filter((m) => /^#% increased /.test(m.template) && word.test(m.template)).reduce((s, m) => s + (m.values[0] ?? 0), 0)

/** Propiedades del objeto que trade deja filtrar, ya calculadas. */
export function itemProps(item: ParsedItem): Partial<Record<PropKey, number>> {
  const out: Partial<Record<PropKey, number>> = {}
  if (item.itemLevel) out.ilvl = item.itemLevel
  if (item.quality) out.quality = item.quality
  if (item.sockets) out.rune_sockets = item.sockets
  const q = item.quality ?? 0
  if (isWeapon(item)) {
    const d = item.damage!
    const aps = item.aps!
    const phys = d.physical ? atQuality20(avg(d.physical), q, increasedOf(item, /Physical Damage/)) * aps : 0
    const ele = d.elemental.reduce((s, r) => s + avg(r), 0) * aps
    const chaos = d.chaos ? avg(d.chaos) * aps : 0
    out.dps = round1(phys + ele + chaos)
    if (phys) out.pdps = round1(phys)
    if (ele) out.edps = round1(ele)
  }
  for (const [k, d] of Object.entries(DEFENCE_PROP) as [keyof typeof DEFENCE_PROP, (typeof DEFENCE_PROP)['ar']][]) {
    const v = item.properties[d.prop]
    if (v) out[k] = Math.round(atQuality20(v, q, increasedOf(item, d.word)))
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
}

/** Filtros de propiedades por defecto: engarces, DPS (armas) y defensas (armaduras) activados. */
export function draftPropFilters(item: ParsedItem): PropFilter[] {
  const props = itemProps(item)
  const order: PropKey[] = ['dps', 'pdps', 'edps', 'ar', 'ev', 'es', 'ward', 'rune_sockets', 'ilvl', 'quality']
  return order
    .filter((k) => props[k] != null)
    .map((k) => {
      const value = props[k]!
      const on = k === 'dps' || k === 'rune_sockets' || (['ar', 'ev', 'es', 'ward'].includes(k) && isArmour(item))
      return { key: k, label: PROP_LABEL[k], value, enabled: on, min: defaultPropMin(k, value) }
    })
}
export function defaultPropMin(k: PropKey, value: number): number {
  // Engarces, nivel y calidad: los del objeto. DPS y defensas: el 90 %.
  return ['rune_sockets', 'ilvl', 'quality'].includes(k) ? value : Math.floor(value * 0.9)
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
    }
  })
  list
    .filter((l) => !l.own && l.ex != null && l.ex > 0)
    .sort((a, b) => a.ex! - b.ex!)
    .slice(0, 5)
    .forEach((l) => (l.used = true))
  return list
}

/** Precio sugerido: mediana de los (hasta) 5 más baratos de otros vendedores. */
export function suggestedPrice(list: PricedListing[]): { ex: number; samples: number } | undefined {
  const used = list.filter((l) => l.used).map((l) => l.ex!).sort((a, b) => a - b)
  if (!used.length) return undefined
  return { ex: used[Math.floor((used.length - 1) / 2)], samples: used.length }
}
