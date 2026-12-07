// Economía en la ventana: busca en trade los objetos de tu cuenta, los valora y guarda instantáneas.
// Todas las peticiones a trade pasan por la cola con límites del proceso principal.

import { api } from './store'
import {
  accountQuery,
  comparables,
  CATEGORY_BUCKETS,
  estimateFromListings,
  fromTrade,
  ninjaValue,
  similarQuery,
  summarise,
  type EcoItem,
  type Snapshot,
  type Valuation,
  type ValuedItem,
} from '../../shared/economy'
import { tr } from '../../shared/i18n'

const KEY = {
  account: 'economy.account',
  scan: (league: string) => `economy.scan.${league}`,
  snaps: (league: string) => `economy.snaps.${league}`,
  vals: 'economy.valuations',
}
/** Las valoraciones de trade valen un día. */
const TRADE_TTL = 24 * 3600_000

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}
const write = (key: string, v: unknown) => localStorage.setItem(key, JSON.stringify(v))

export const savedAccount = () => read<string>(KEY.account, '')
export const saveAccount = (v: string) => write(KEY.account, v)

export interface Scan {
  at: number
  account: string
  items: EcoItem[]
  /** Había más de lo que trade deja ver (más de 100 en alguna categoría). */
  incomplete: boolean
}
export const savedScan = (league: string) => read<Scan | null>(KEY.scan(league), null)
export const savedSnapshots = (league: string) => read<Snapshot[]>(KEY.snaps(league), [])

type Progress = (msg: string) => void

/** Todos los objetos de la cuenta en trade (pestañas públicas). */
export async function scanAccount(account: string, league: string, progress: Progress): Promise<Scan> {
  const found = new Map<string, string>() // id del anuncio -> id de la búsqueda (hace falta para /fetch)
  let incomplete = false
  const search = async (category?: string, sort: 'asc' | 'desc' = 'desc') => {
    const r = await api.trade.search(league, accountQuery(account, category, sort))
    for (const id of r.result) if (!found.has(id)) found.set(id, r.id)
    return r as { total: number; result: string[] }
  }

  progress(tr('Buscando tus objetos en trade…'))
  const all = await search()
  if (all.total > all.result.length) {
    // Trade enseña 100 por búsqueda: se parte por categorías (y subcategorías si hace falta).
    for (const b of CATEGORY_BUCKETS) {
      progress(tr('Hay {total} objetos: buscando por categorías ({id})…', { total: all.total, id: b.id }))
      const r = await search(b.id)
      if (r.total <= r.result.length) continue
      for (const sub of b.sub ?? []) {
        const s = await search(sub)
        if (s.total > s.result.length) {
          const asc = await search(sub, 'asc')
          if (s.total > s.result.length + asc.result.length) incomplete = true
        }
      }
      if (!b.sub) {
        const asc = await search(b.id, 'asc')
        if (r.total > r.result.length + asc.result.length) incomplete = true
      }
    }
  }

  // /fetch de 10 en 10, agrupados por la búsqueda de la que salen.
  const byQuery = new Map<string, string[]>()
  for (const [id, q] of found) byQuery.set(q, [...(byQuery.get(q) ?? []), id])
  const items: EcoItem[] = []
  let done = 0
  for (const [q, ids] of byQuery) {
    for (let i = 0; i < ids.length; i += 10) {
      progress(tr('Leyendo objetos {v}–{v2} de {size}…', { v: done + 1, v2: Math.min(done + 10, found.size), size: found.size }))
      const r = await api.trade.fetch(ids.slice(i, i + 10), q)
      for (const x of r.result ?? []) {
        const it = fromTrade(x)
        if (it) items.push(it)
      }
      done += Math.min(10, ids.length - i)
    }
  }
  const scan: Scan = { at: Date.now(), account, items, incomplete }
  write(KEY.scan(league), scan)
  return scan
}

/** Valoración de cada objeto: poe.ninja si lo tiene; si no, la última de trade (si no ha caducado). */
export function applyValues(items: EcoItem[], prices: Record<string, number>): ValuedItem[] {
  const cache = read<Record<string, Valuation>>(KEY.vals, {})
  const now = Date.now()
  return items.map((i) => {
    const n = ninjaValue(i, prices)
    if (n != null) return { ...i, value: { unit: n, source: 'ninja', at: now } }
    const c = cache[i.id]
    if (c && now - c.at < TRADE_TTL) return { ...i, value: c }
    return { ...i }
  })
}

/** Busca objetos parecidos en trade (sin los tuyos) y guarda la estimación. */
export async function valueWithTrade(item: EcoItem, league: string, account: string, prices: Record<string, number>): Promise<Valuation> {
  const r = await api.trade.search(league, similarQuery(item))
  let v: Valuation = { unit: 0, source: 'none', samples: 0, found: r.total, comparables: [], at: Date.now() }
  if (r.result.length) {
    const f = await api.trade.fetch(r.result.slice(0, 10), r.id)
    const comps = comparables(f.result, item, account, prices)
    const est = estimateFromListings(f.result, account, prices)
    v = est
      ? { unit: est.unit, source: 'trade', samples: est.samples, found: r.total, comparables: comps, at: Date.now() }
      : { ...v, comparables: comps }
  }
  const cache = read<Record<string, Valuation>>(KEY.vals, {})
  // Se limpian las caducadas para que no crezca sin fin.
  for (const [k, c] of Object.entries(cache)) if (Date.now() - c.at > TRADE_TTL) delete cache[k]
  cache[item.id] = v
  write(KEY.vals, cache)
  return v
}

/** Guarda una instantánea del valor total (una cada 5 min como mucho: si no, sustituye a la última). */
export function addSnapshot(league: string, items: ValuedItem[], divine: number): Snapshot[] {
  const s = summarise(items)
  const snap: Snapshot = { at: Date.now(), total: s.total, divine, tabs: Object.fromEntries(s.tabs.map((t) => [t.tab, t.total])) }
  const list = savedSnapshots(league)
  if (list.length && snap.at - list[list.length - 1].at < 5 * 60_000) list[list.length - 1] = snap
  else list.push(snap)
  const trimmed = list.slice(-500)
  write(KEY.snaps(league), trimmed)
  return trimmed
}

export function clearHistory(league: string) {
  localStorage.removeItem(KEY.snaps(league))
}
