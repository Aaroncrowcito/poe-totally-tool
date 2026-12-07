// Cronómetro de speedrun para la campaña: splits en los puntos de la historia (cada zona con su jefe, solo jefes
// o final de cada acto),
// comparados con tu mejor run (PB) y con tus mejores segmentos (oro), como en LiveSplit.
// Los tiempos se toman de la propia guía: un split se marca cuando la guía pasa la página de ese jefe/acto,
// es decir, al entrar en la zona que completa esa página según Client.txt.

import { SECTION_LABELS, titleCase, type GuidePage } from './guide'
import { tr } from './i18n'

export type SplitMode = 'zone' | 'boss' | 'act'

export interface SplitDef {
  /** Clave estable del split: la página de la guía que lo completa ("pg12"). */
  key: string
  label: string
  /** Jefes de ese tramo (modo zona). */
  boss?: string
  section: number
}

export interface SpeedrunRecord {
  /** Tiempo acumulado (ms desde el inicio) en cada split. */
  splits: Record<string, number>
  total: number
  date: number
}

export interface SpeedrunData {
  on: boolean
  mode: SplitMode
  /** Mejor run por variante de guía y modo (`${variante}|${modo}`). */
  pbs: Record<string, SpeedrunRecord>
  /** Modo streamer: Esc (menú del juego) pausa el cronómetro y vuelve a contar al seguir jugando. */
  streamer: boolean
  /** Mejor segmento de cada split (`${variante}|${modo}` -> clave -> ms). */
  golds: Record<string, Record<string, number>>
}

export const defaultSpeedrun = (): SpeedrunData => ({ on: false, mode: 'zone', streamer: false, pbs: {}, golds: {} })

export const pageKey = (index: number) => `pg${index}`

/** Estado mínimo del run que necesita el cronómetro (es parte de LevelingState). */
export interface RunClock {
  runStartedAt?: number
  pausedAt?: number
  pausedMs?: number
  /** Por qué está en pausa: a mano, por el menú del juego (modo streamer) o fuera del personaje. */
  pauseReason?: PauseReason
  /** Tiempo final si el run ha terminado. */
  finished?: number
}

/** Tiempo de juego del run (sin las pausas). */
export function elapsed(s: RunClock, now = Date.now()): number {
  if (s.finished !== undefined) return s.finished
  if (s.runStartedAt === undefined) return 0
  return Math.max(0, (s.pausedAt ?? now) - s.runStartedAt - (s.pausedMs ?? 0))
}

// ---------- Splits a partir de la guía ----------

const isHint = (l: string) => l.includes('(hint)_')
const NOT_BOSS = new Set(['everything', 'it', 'all', 'them', 'boss'])
/** Nombres de la guía que no son el nombre del jefe. */
const BOSS_NAMES: Record<string, string> = { 'boss ritual': 'the King in the Mists' }

/** Jefes de una línea: lo que sigue a "kill" (saltando iconos) y los "arena:nombre". */
export function bossesOf(line: string): string[] {
  if (isHint(line) || line.includes('optional:')) return []
  const tokens = line.replace(/(leaguestart|twinkrun):\s*/g, '').split(/\s+/)
  const out: string[] = []
  const add = (raw: string) => {
    if (raw.startsWith('(color:') || raw.startsWith('(quest:') || raw.includes('areaid')) return
    const name = raw.replace(/^arena:/, '').replace(/[,:.;]+$/, '').replace(/_/g, ' ').trim()
    const label = BOSS_NAMES[name] ?? name
    if (name && !NOT_BOSS.has(name) && !out.includes(label)) out.push(label)
  }
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.startsWith('arena:')) add(t)
    else if (t === 'kill' || t === 'defeat') {
      let j = i + 1
      while (tokens[j]?.startsWith('(img:')) j++
      if (tokens[j] && !tokens[j].startsWith('arena:')) add(tokens[j])
    }
  }
  return out
}

/**
 * Lista de splits del modo elegido con las páginas visibles de la guía.
 * @param zoneName nombre de una zona a partir de su ID (para el modo zona).
 */
export function splitList(pages: GuidePage[], mode: SplitMode, zoneName: (id: string) => string = (id) => id): SplitDef[] {
  const visible = pages.filter((p) => p.visible)
  if (mode === 'act') {
    const last = new Map<number, GuidePage>()
    for (const p of visible) last.set(p.section, p)
    return [...last.values()].map((p) => ({ key: pageKey(p.index), label: SECTION_LABELS[p.section] ?? tr('Sección {v}', { v: p.section + 1 }), section: p.section }))
  }
  const out: SplitDef[] = []
  if (mode === 'zone') {
    // Un split por zona, la primera vez que entras en ella. Los jefes de un tramo que acaba en una zona ya visitada
    // (volver a la ciudad, a un cruce…) pasan al siguiente split.
    const seen = new Set<string>()
    let pending: string[] = []
    for (const p of visible) {
      pending.push(...p.lines.flatMap(bossesOf).filter((n) => !pending.includes(n)))
      if (!p.target || seen.has(p.target)) continue
      seen.add(p.target)
      out.push({ key: pageKey(p.index), label: zoneName(p.target), boss: pending.length ? pending.map(titleCase).join(' / ') : undefined, section: p.section })
      pending = []
    }
    return out
  }
  for (const p of visible) {
    const names = p.lines.flatMap(bossesOf)
    if (names.length) out.push({ key: pageKey(p.index), label: names.map(titleCase).join(' / '), section: p.section })
  }
  return out
}

// ---------- Marcar splits ----------

export interface SplitState extends RunClock {
  splits?: Record<string, number>
  speedrun?: SpeedrunData
}

/**
 * Marca como completadas las páginas visibles de `from` a `to` (incluidas) con el tiempo actual.
 * Si el speedrun está activo, actualiza los mejores segmentos y, al llegar al último split, el PB.
 */
export function completePages<S extends SplitState>(pages: GuidePage[], state: S, from: number, to: number, variant: string, now = Date.now()): S {
  if (state.runStartedAt === undefined || state.finished !== undefined) return state
  const t = elapsed(state, now)
  const splits = { ...(state.splits ?? {}) }
  let changed = false
  for (let i = Math.max(0, from); i <= to && i < pages.length; i++) {
    const k = pageKey(i)
    if (pages[i].visible && splits[k] === undefined) {
      splits[k] = t
      changed = true
    }
  }
  if (!changed) return state
  const next: S = { ...state, splits }
  const sr = state.speedrun
  if (!sr?.on) return next

  const list = splitList(pages, sr.mode)
  const id = `${variant}|${sr.mode}`
  const golds = { ...(sr.golds[id] ?? {}) }
  let prev = 0
  for (const s of list) {
    const at = splits[s.key]
    if (at === undefined) break
    const seg = at - prev
    if (state.splits?.[s.key] === undefined && (golds[s.key] === undefined || seg < golds[s.key])) golds[s.key] = seg
    prev = at
  }
  const speedrun: SpeedrunData = { ...sr, golds: { ...sr.golds, [id]: golds } }
  const lastKey = list[list.length - 1]?.key
  if (lastKey && splits[lastKey] !== undefined) {
    next.finished = splits[lastKey]
    const pb = sr.pbs[id]
    if (!pb || next.finished < pb.total) {
      const own: Record<string, number> = {}
      for (const s of list) if (splits[s.key] !== undefined) own[s.key] = splits[s.key]
      speedrun.pbs = { ...sr.pbs, [id]: { splits: own, total: next.finished, date: now } }
    }
  }
  next.speedrun = speedrun
  return next
}

export type PauseReason = 'manual' | 'menu' | 'away'

export function togglePause<S extends RunClock>(s: S, now = Date.now(), reason: PauseReason = 'manual'): S {
  if (s.runStartedAt === undefined || s.finished !== undefined) return s
  if (s.pausedAt !== undefined) return { ...s, pausedAt: undefined, pauseReason: undefined, pausedMs: (s.pausedMs ?? 0) + (now - s.pausedAt) }
  return { ...s, pausedAt: now, pauseReason: reason }
}

export type MenuInput = 'escape' | 'other'

/**
 * Has salido del personaje (vuelta a la selección de personajes o juego cerrado): el cronómetro se para.
 * Una pausa manual se respeta; una del menú pasa a ser "fuera" (el menú ya no está abierto al volver).
 */
export function onAway<S extends RunClock>(s: S, now = Date.now()): S {
  if (s.runStartedAt === undefined || s.finished !== undefined) return s
  if (s.pausedAt === undefined) return togglePause(s, now, 'away')
  return s.pauseReason === 'menu' ? { ...s, pauseReason: 'away' } : s
}

/** Vuelves a una zona con el personaje (fin de la pantalla de carga): sigue contando. */
export function onBack<S extends RunClock>(s: S, now = Date.now()): S {
  return s.pausedAt !== undefined && s.pauseReason === 'away' ? togglePause(s, now) : s
}

/**
 * Modo streamer: Esc abre el menú del juego y para el cronómetro; Esc otra vez (cerrar el menú), un clic o
 * cualquier otra tecla vuelven a ponerlo en marcha. Una pausa manual no se toca.
 */
export function onMenuInput<S extends RunClock>(s: S, input: MenuInput, now = Date.now()): S {
  if (s.runStartedAt === undefined || s.finished !== undefined) return s
  if (s.pausedAt === undefined) return input === 'escape' ? togglePause(s, now, 'menu') : s
  return s.pauseReason === 'menu' ? togglePause(s, now) : s
}

// ---------- Vista ----------

export interface SplitRow extends SplitDef {
  /** Tiempo acumulado en este split (si ya se ha pasado). */
  time?: number
  /** Duración del segmento. */
  segment?: number
  /** Diferencia con el PB en este punto (negativo = vas por delante). */
  delta?: number
  /** Mejor segmento de siempre. */
  gold: boolean
  current: boolean
}

export function splitRows(list: SplitDef[], splits: Record<string, number>, pb: SpeedrunRecord | undefined, golds: Record<string, number> | undefined): SplitRow[] {
  let prev = 0
  let currentSet = false
  return list.map((s) => {
    const time = splits[s.key]
    const row: SplitRow = { ...s, time, gold: false, current: false }
    if (time !== undefined) {
      row.segment = time - prev
      if (pb?.splits[s.key] !== undefined) row.delta = time - pb.splits[s.key]
      row.gold = golds?.[s.key] !== undefined && row.segment <= golds[s.key]
      prev = time
    } else if (!currentSet) {
      row.current = currentSet = true
    }
    return row
  })
}

/** Suma de los mejores segmentos (el mejor tiempo teórico). */
export function sumOfBest(list: SplitDef[], golds: Record<string, number> | undefined): number | undefined {
  if (!golds || !list.length || list.some((s) => golds[s.key] === undefined)) return undefined
  return list.reduce((a, s) => a + golds[s.key], 0)
}

/** "-0:12.3" / "+1:05" para las diferencias con el PB. */
export function formatDelta(ms: number): string {
  const sign = ms < 0 ? '−' : '+'
  const a = Math.abs(ms)
  const s = Math.floor(a / 1000)
  const m = Math.floor(s / 60)
  const body = m ? `${m}:${String(s % 60).padStart(2, '0')}` : `${s}.${Math.floor((a % 1000) / 100)}`
  return sign + body
}

/** Tiempo con centésimas, separadas para mostrarlas más pequeñas: { main: "6:14", frac: "46" }. */
export function timerParts(ms: number): { main: string; frac: string } {
  const t = Math.max(0, ms)
  const s = Math.floor(t / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const pad = (n: number) => String(n).padStart(2, '0')
  return { main: (h ? `${h}:${pad(m)}:` : `${m}:`) + pad(s % 60), frac: pad(Math.floor((t % 1000) / 10)) }
}

/** Tiempo con décimas: "1:02:03.4" / "12:03.4". */
export function formatTimer(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const pad = (n: number) => String(n).padStart(2, '0')
  const tenth = Math.floor((Math.max(0, ms) % 1000) / 100)
  return (h ? `${h}:${pad(m)}:` : `${m}:`) + `${pad(s % 60)}.${tenth}`
}
