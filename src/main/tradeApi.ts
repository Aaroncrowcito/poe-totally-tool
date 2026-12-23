// Cliente de la API oficial de trade (PoE1) y trade2 (PoE2). Todas las peticiones pasan por una cola
// que respeta las cabeceras X-Rate-Limit-* que devuelve GGG.

import { net } from 'electron'
import { gameInfo, type GameId } from '../shared/games'
import { tr } from '../shared/i18n'

const USER_AGENT = 'poe-totally-tool (open-source overlay, not affiliated with GGG)'

/** Juego activo: lo fija main al arrancar (cambiar de juego reinicia la app). */
let game = gameInfo('poe2')
export function setTradeGame(id: GameId) {
  game = gameInfo(id)
  cache.clear()
}
const base = () => `https://www.pathofexile.com/api/${game.trade.api}`

interface Rule {
  max: number
  periodSec: number
}

class RateLimiter {
  /** policyName -> reglas conocidas */
  private rules = new Map<string, Rule[]>()
  /** policyName -> timestamps (ms) de peticiones hechas */
  private history = new Map<string, number[]>()
  private blockedUntil = 0
  private chain: Promise<unknown> = Promise.resolve()

  schedule<T>(policy: string, task: () => Promise<T>): Promise<T> {
    const run = async () => {
      await this.waitTurn(policy)
      this.record(policy)
      return task()
    }
    const p = this.chain.then(run, run)
    this.chain = p.catch(() => undefined)
    return p
  }

  private async waitTurn(policy: string) {
    for (;;) {
      const waitMs = this.waitMs(policy)
      if (waitMs <= 0) return
      await new Promise((r) => setTimeout(r, Math.min(waitMs, 5000)))
    }
  }

  /** Lo que falta para poder hacer otra petición sin pasarse del límite. */
  private waitMs(policy: string): number {
    const now = Date.now()
    let waitMs = Math.max(0, this.blockedUntil - now)
    const hist = this.history.get(policy) ?? []
    for (const rule of this.rules.get(policy) ?? []) {
      const windowStart = now - rule.periodSec * 1000
      const inWindow = hist.filter((t) => t > windowStart)
      // Margen de 1 petición para no rozar el límite.
      const max = Math.max(1, rule.max - 1)
      if (inWindow.length >= max) waitMs = Math.max(waitMs, inWindow[inWindow.length - max] + rule.periodSec * 1000 - now + 50)
    }
    return waitMs
  }

  /** Segundos de espera de la búsqueda y de los anuncios, para enseñar la cuenta atrás. */
  get waitSeconds() {
    return Math.ceil(Math.max(this.waitMs('search'), this.waitMs('fetch')) / 1000)
  }

  private record(policy: string) {
    const hist = this.history.get(policy) ?? []
    hist.push(Date.now())
    this.history.set(policy, hist.slice(-200))
  }

  update(policy: string, headers: Headers, status: number) {
    const rulesHeader = headers.get('x-rate-limit-rules')
    const rules: Rule[] = []
    for (const name of (rulesHeader ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
      const value = headers.get(`x-rate-limit-${name.toLowerCase()}`)
      for (const part of (value ?? '').split(',')) {
        const [max, period] = part.split(':').map(Number)
        if (max && period) rules.push({ max, periodSec: period })
      }
    }
    if (rules.length) this.rules.set(policy, rules)
    if (status === 429) {
      const retry = Number(headers.get('retry-after') ?? '60')
      this.blockedUntil = Date.now() + retry * 1000
    }
  }

  get blockedSeconds() {
    return Math.max(0, Math.ceil((this.blockedUntil - Date.now()) / 1000))
  }
}

const limiter = new RateLimiter()

export class TradeApiError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}

async function request<T>(policy: string, path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  return limiter.schedule(policy, async () => {
    const res = await net.fetch(`${base()}${path}`, {
      method: init?.method ?? 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init?.body ? JSON.stringify(init.body) : undefined,
    })
    limiter.update(policy, res.headers, res.status)
    if (res.status === 429) {
      throw new TradeApiError(tr('Límite de peticiones de GGG alcanzado. Espera {s} s.', { s: limiter.blockedSeconds }), 429)
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      let msg = text
      try {
        msg = JSON.parse(text)?.error?.message ?? text
      } catch {}
      throw new TradeApiError(`Error ${res.status} de la API de trade: ${msg.slice(0, 200)}`, res.status)
    }
    return (await res.json()) as T
  })
}

// Los datos estáticos casi no cambian: se cachean en memoria durante la sesión.
const cache = new Map<string, Promise<unknown>>()
function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (!cache.has(key)) {
    const p = fn()
    p.catch(() => cache.delete(key))
    cache.set(key, p)
  }
  return cache.get(key) as Promise<T>
}

export const tradeApi = {
  leagues: () => cached('leagues', () => request<{ result: any[] }>('data', '/data/leagues')),
  stats: () => cached('stats', () => request<{ result: any[] }>('data', '/data/stats')),
  items: () => cached('items', () => request<{ result: any[] }>('data', '/data/items')),
  waitSeconds: () => limiter.waitSeconds,
  static: () => cached('static', () => request<{ result: any[] }>('data', '/data/static')),

  search: (league: string, body: unknown) =>
    request<{ id: string; result: string[]; total: number }>(
      'search',
      `/search/${game.trade.realmPath}${encodeURIComponent(league)}`,
      { method: 'POST', body },
    ),

  fetch: (ids: string[], queryId: string) =>
    request<{ result: any[] }>(
      'fetch',
      `/fetch/${ids.slice(0, 10).join(',')}?query=${encodeURIComponent(queryId)}&realm=${game.trade.realm}`,
    ),

  exchange: (league: string, body: unknown) =>
    request<{ id: string; result: Record<string, any>; total: number }>(
      'exchange',
      `/exchange/${game.trade.realmPath}${encodeURIComponent(league)}`,
      { method: 'POST', body },
    ),

  /** URL para abrir la búsqueda en la web oficial. */
  searchUrl: (league: string, queryId: string) =>
    `${game.links.trade}/search/${game.trade.realmPath}${encodeURIComponent(league)}/${queryId}`,
  exchangeUrl: (league: string, queryId: string) =>
    `${game.links.trade}/exchange/${game.trade.realmPath}${encodeURIComponent(league)}/${queryId}`,
}
