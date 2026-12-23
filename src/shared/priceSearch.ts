// Búsqueda de precio con cabeza: marca los mods que varían entre copias de un único y, si salen
// muy pocos anuncios, quita los filtros menos importantes. Puro: las peticiones se le pasan.

import type { ParsedItem } from './itemParser'
import { USES_ID, type PropFilter, type PropKey, type listingAsItem } from './priceCheck'
import { invertedTemplate, type StatFilterDraft } from './trade'

/** Con menos anuncios que esto se aflojan los filtros. */
export const MIN_RESULTS = 5
const MAX_STEPS = 3

const LOW = /Attribute Requirements|Light Radius|Thorns|Stun|Accuracy|Regeneration|Life per|Mana per|on Kill|Leech|Flask|Charm|Ailment Threshold|Freeze Buildup|Knockback|to Armour$|to Evasion Rating$/i
const HIGH = /Critical|Damage|to Level of|Movement Speed|Attack Speed|Cast Speed|Rarity of Items|Spirit|additional|Energy Shield/i

/** Cuánto pesa un mod en el precio. Es una estimación: decide qué se quita primero al aflojar. */
export function importance(f: StatFilterDraft): number {
  const id = f.stat?.id ?? ''
  if (f.pseudo) {
    if (id.endsWith('total_life')) return 9
    if (id.endsWith('total_resistance')) return 8
    if (id === USES_ID) return 5
    if (id.endsWith('chaos_resistance')) return 4
    return 3
  }
  const text = f.mod?.text ?? f.label
  if (/Affinity$/.test(text)) return /Greater/.test(text) ? 9 : /Moderate/.test(text) ? 6 : 3
  const tier = f.mod?.tier
  const byTier = tier == null ? 0 : tier === 1 ? 2 : tier === 2 ? 1 : tier >= 5 ? -2 : 0
  return (LOW.test(text) ? 2 : HIGH.test(text) ? 8 : 5) + byTier
}
const PROP_IMPORTANCE: Partial<Record<PropKey, number>> = { rune_sockets: 3, quality: 3, map_packsize: 4, ilvl: 6 }

/** Quita (desmarca) los `n` filtros menos importantes y devuelve sus nombres. Deja siempre alguno, salvo en únicos. */
export function relax(item: ParsedItem, filters: StatFilterDraft[], props: PropFilter[], n: number): string[] {
  const on = [
    ...filters.filter((f) => f.enabled && f.stat).map((f) => ({ f, label: f.label, w: importance(f) })),
    ...props.filter((p) => p.enabled).map((p) => ({ f: p, label: p.label, w: PROP_IMPORTANCE[p.key] ?? 10 })),
  ].sort((a, b) => a.w - b.w)
  const keep = item.rarity === 'Unique' ? 0 : 1
  const out = on.slice(0, Math.max(0, Math.min(n, on.length - keep)))
  for (const x of out) {
    x.f.enabled = false
    x.f.dropped = true
  }
  return out.map((x) => x.label)
}

const norm = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * Marca los mods de un único que no traen todas sus copias (los que varían deciden el precio).
 * Hacen falta al menos 4 anuncios y que le falte a uno de cada cuatro.
 */
export function tickVariableMods(filters: StatFilterDraft[], listings: Pick<ReturnType<typeof listingAsItem>, 'mods'>[]): string[] {
  if (listings.length < 4) return []
  const seen = listings.map((l) => new Set(l.mods.map((m) => norm(m.template))))
  const out: string[] = []
  for (const f of filters) {
    if (f.pseudo || f.enabled || !f.stat || !f.mod || !['explicit', 'fractured', 'desecrated'].includes(f.mod.source)) continue
    const names = [f.mod.template, invertedTemplate(f.mod.template)].filter((x): x is string => !!x).map(norm)
    const missing = seen.filter((s) => !names.some((x) => s.has(x))).length
    if (missing / seen.length < 0.25) continue
    f.enabled = true
    out.push(f.label)
  }
  return out
}

export interface SearchResult {
  id: string
  total: number
  result: string[]
}
export interface AutoSearch {
  res: SearchResult
  raw: any[]
  /** Mods del único que se han marcado solos porque cambian de una copia a otra. */
  variable: string[]
  /** Filtros quitados para encontrar más anuncios. */
  dropped: string[]
}

/** Primera búsqueda de un objeto. Cambia `filters` y `props` cuando tiene que marcar o quitar algo. */
export async function autoSearch(a: {
  item: ParsedItem
  filters: StatFilterDraft[]
  props: PropFilter[]
  search: () => Promise<SearchResult>
  fetch: (res: SearchResult) => Promise<any[]>
  parse: (item: any) => ReturnType<typeof listingAsItem>
}): Promise<AutoSearch> {
  let res = await a.search()
  let raw: any[] | null = null
  let variable: string[] = []
  if (a.item.rarity === 'Unique' && !a.item.unidentified && res.total >= MIN_RESULTS) {
    raw = await a.fetch(res)
    variable = tickVariableMods(a.filters, raw.filter(Boolean).map((r) => a.parse(r.item)))
    if (variable.length) {
      res = await a.search()
      raw = null
    }
  }
  const dropped: string[] = []
  for (let i = 0; i < MAX_STEPS && res.total < MIN_RESULTS; i++) {
    const names = relax(a.item, a.filters, a.props, res.total === 0 ? 2 : 1)
    if (!names.length) break
    dropped.push(...names)
    res = await a.search()
    raw = null
  }
  return { res, raw: raw ?? (await a.fetch(res)), variable, dropped }
}
