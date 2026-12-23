// Datos de trade compartidos por los paneles (se piden una vez por sesión).

import { api, game, state, updateSettings } from './store'
import { buildItemIndex, buildStatIndex, type ItemIndex, type StatIndex, type TradeStaticGroup } from '../../shared/trade'

let statIndex: Promise<StatIndex> | null = null
let staticGroups: Promise<TradeStaticGroup[]> | null = null
let leagues: Promise<{ id: string; text: string }[]> | null = null

export function getStatIndex() {
  statIndex ??= api.trade.stats().then((r: any) => buildStatIndex(r.result))
  statIndex.catch(() => (statIndex = null))
  return statIndex
}

let itemIndex: Promise<ItemIndex> | null = null
export function getItemIndex() {
  itemIndex ??= api.trade.items().then((r: any) => buildItemIndex(r.result))
  itemIndex.catch(() => (itemIndex = null))
  return itemIndex
}

export function getStatic() {
  staticGroups ??= api.trade.static().then((r: any) => r.result as TradeStaticGroup[])
  staticGroups.catch(() => (staticGroups = null))
  return staticGroups
}

export function getLeagues() {
  leagues ??= api.trade.leagues().then((r: any) =>
    (r.result as any[]).filter((l) => !l.realm || l.realm === game.value.trade.realm).map((l) => ({ id: l.id, text: l.text ?? l.id })),
  )
  leagues.catch(() => (leagues = null))
  return leagues
}

/** Liga elegida o, si no hay, la primera que devuelve GGG (la de desafío actual). */
export async function currentLeague(): Promise<string> {
  if (state.settings?.league) return state.settings.league
  const list = await getLeagues()
  const league = list[0]?.id ?? 'Standard'
  await updateSettings({ league })
  return league
}


/** Precio en exaltadas de cada moneda (orbes, omens, esencias, huesos) según poe.ninja, en la liga elegida. */
export async function exaltedPrices(): Promise<Record<string, number>> {
  return api.pob.prices(await currentLeague())
}
