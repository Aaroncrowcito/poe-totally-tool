// Precios de la moneda de PoE2 desde poe.ninja (agrega el mercado de intercambio oficial).
// Se usan en el simulador de crafteo (coste de cada estrategia) y en Economía (valor de lo que tienes a la venta).
import { net } from 'electron'
import { MARKET_CATEGORIES, type MarketOverview, type MarketRow } from '../shared/market'
import { tr } from '../shared/i18n'

const UA = 'poe-totally-tool (open-source overlay, not affiliated with GGG)'
/** Todo lo que poe.ninja agrega del mercado de intercambio: orbes, omens, esencias, huesos, runas, fragmentos… */
const TYPES = ['Currency', 'Ritual', 'Essences', 'Abyss', 'Fragments', 'Runes', 'Delirium', 'Breach', 'Expedition', 'UncutGems', 'LineageSupportGems', 'SoulCores', 'Idols', 'Verisium']
interface PriceData {
  prices: Record<string, number>
  /** Categoría de poe.ninja de cada objeto (Currency, Essences, Runes…). */
  categories: Record<string, string>
}
const cache = new Map<string, { at: number; data: Promise<PriceData> }>()

/** Precio en exaltadas de cada moneda por nombre (caché de 30 min por liga). */
export async function ninjaPrices(league: string): Promise<Record<string, number>> {
  return (await priceData(league)).prices
}

/** Categoría de poe.ninja de cada objeto del mercado de intercambio, para saber de qué tipo es una pestaña. */
export async function ninjaCategories(league: string): Promise<Record<string, string>> {
  return (await priceData(league)).categories
}

function priceData(league: string): Promise<PriceData> {
  const c = cache.get(league)
  if (c && Date.now() - c.at < 30 * 60_000) return c.data
  const data = (async (): Promise<PriceData> => {
    const out: Record<string, number> = {}
    const categories: Record<string, string> = {}
    for (const type of TYPES) {
      const url = `https://poe.ninja/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=${type}`
      const res = await net.fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } })
      if (!res.ok) {
        // Una categoría que falte no debe dejar sin precios al resto (la de moneda sí es imprescindible).
        if (type === 'Currency') throw new Error(tr('poe.ninja respondió {status}', { status: res.status }))
        continue
      }
      const d = (await res.json()) as {
        core: { primary: string; rates: Record<string, number> }
        lines: { id: string; primaryValue: number }[]
        items: { id: string; name: string }[]
      }
      // primaryValue va en la moneda principal (divinas); rates.exalted = exaltadas por divina.
      const toEx = d.core.primary === 'exalted' ? 1 : d.core.rates.exalted
      const names = new Map(d.items.map((i) => [i.id, i.name]))
      for (const i of d.items) categories[i.name] ??= type
      for (const l of d.lines) {
        const name = names.get(l.id)
        if (name && l.primaryValue > 0 && toEx) out[name] = l.primaryValue * toEx
      }
    }
    out['Exalted Orb'] = 1
    return { prices: out, categories }
  })()
  cache.set(league, { at: Date.now(), data })
  data.catch(() => cache.delete(league))
  return data
}

// ---------------------------------------------------------------- Economía (todas las categorías)
// Iconos: los de moneda llegan de assets.poe.ninja (desde la 1.0) y los de únicos de web.poecdn.com.
// Los dos tienen que estar permitidos en img-src (src/renderer/index.html).
const CDN = 'https://web.poecdn.com'
const img = (src?: string) => (!src ? '' : src.startsWith('http') ? src : CDN + src)
const overviewCache = new Map<string, { at: number; data: Promise<MarketOverview> }>()

interface NinjaCore {
  items?: { id: string; name: string; image: string }[]
  rates: { exalted?: number; chaos?: number }
  primary: string
}

/** Precios de una categoría de poe.ninja, normalizados en divinas (caché de 10 min por liga y categoría). */
export function ninjaOverview(league: string, type: string, force = false): Promise<MarketOverview> {
  const cat = MARKET_CATEGORIES.find((c) => c.type === type)
  if (!cat) return Promise.reject(new Error(tr('Categoría desconocida: {type}', { type })))
  const key = `${league}|${type}`
  const c = overviewCache.get(key)
  if (!force && c && Date.now() - c.at < 10 * 60_000) return c.data
  const data = (async (): Promise<MarketOverview> => {
    const path = cat.source === 'exchange' ? 'exchange/current/overview' : 'stash/current/item/overview'
    const url = `https://poe.ninja/poe2/api/economy/${path}?league=${encodeURIComponent(league)}&type=${type}`
    const res = await net.fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } })
    if (!res.ok) throw new Error(tr('poe.ninja respondió {status}', { status: res.status }))
    const d = (await res.json()) as { core: NinjaCore; lines: any[]; items?: { id: string; name: string; image: string; detailsId?: string }[] }
    const rates = { exalted: d.core.rates.exalted ?? 0, chaos: d.core.rates.chaos ?? 0 }
    const currencyIcons: Record<string, string> = {}
    for (const i of d.core.items ?? []) currencyIcons[i.id] = img(i.image)
    let rows: MarketRow[]
    if (cat.source === 'exchange') {
      const items = new Map((d.items ?? []).map((i) => [i.id, i]))
      for (const i of d.items ?? []) if (!currencyIcons[i.id]) currencyIcons[i.id] = img(i.image)
      rows = d.lines
        .map((l): MarketRow | null => {
          const it = items.get(l.id)
          if (!it) return null
          return {
            id: l.id,
            name: it.name,
            icon: img(it.image),
            value: l.primaryValue ?? 0,
            change: l.sparkline?.totalChange ?? 0,
            spark: l.sparkline?.data ?? [],
            volume: l.volumePrimaryValue,
            popular: l.maxVolumeCurrency ? { currency: l.maxVolumeCurrency, rate: l.maxVolumeRate ?? 0 } : undefined,
            detailsId: it.detailsId,
          }
        })
        .filter((r): r is MarketRow => !!r)
    } else {
      rows = d.lines.map((l) => ({
        id: String(l.id),
        name: l.name,
        base: l.baseType,
        icon: img(l.icon),
        value: l.primaryValue ?? 0,
        change: l.sparkLine?.totalChange ?? 0,
        spark: l.sparkLine?.data ?? [],
        listings: l.listingCount,
        corrupted: !!l.corrupted,
        category: l.category,
        level: l.levelRequired,
        mods: [...(l.implicitModifiers ?? []), ...(l.explicitModifiers ?? [])].map((m: { text: string }) => m.text),
        flavour: l.flavourText,
        detailsId: l.detailsId,
      }))
    }
    rows.sort((a, b) => b.value - a.value)
    return { type, rates, currencyIcons, rows, fetchedAt: Date.now() }
  })()
  overviewCache.set(key, { at: Date.now(), data })
  data.catch(() => overviewCache.delete(key))
  return data
}
