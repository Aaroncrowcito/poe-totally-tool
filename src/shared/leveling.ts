// Estado de la guía de leveo: página actual, timers por acto y datos de la zona.
// Avanza cuando Client.txt dice que se genera la zona objetivo de la página.

import { actOf, type GuidePage } from './guide'
import { completePages, defaultSpeedrun, type PauseReason, type SpeedrunData } from './speedrun'

/** Versión de la guía incluida. Al cambiar (1.0: sin interludios, 98 páginas en vez de 136), las páginas y los
 *  splits guardados ya no corresponden: la guía se recoloca por zona y los PB van aparte. */
export const GUIDE_REV = '1.0'

/** Variante de la guía (incluida, con su versión, o importada, y sus opciones): cada una tiene su PB de speedrun. */
export function guideVariantKey(custom: boolean, l: { leagueStart: boolean; optionals: boolean }): string {
  return `${custom ? 'c' : 'd' + GUIDE_REV}|${l.leagueStart}|${l.optionals}`
}

/** Progreso guardado con la guía de antes: se coloca en la página siguiente a la última zona visitada
 *  (o al principio) y se olvidan los splits de esa guía. null = no hace falta. */
export function migrateGuide(pages: GuidePage[], l: LevelingState): LevelingState | null {
  if (l.guideRev === GUIDE_REV) return null
  const start = nextVisible(pages, 0)
  const page = (l.areaId ? resyncPage(pages, 0, l.areaId) : null) ?? start
  return { ...l, page, guideRev: GUIDE_REV, splits: {}, finished: undefined }
}

export interface LevelingState {
  /** Índice global de la página actual (ver GuidePage.index). */
  page: number
  /** Versión de la guía incluida con la que se guardó la página (ver GUIDE_REV). */
  guideRev?: string
  leagueStart: boolean
  optionals: boolean
  runStartedAt?: number
  actStartedAt?: number
  currentAct?: string
  /** Tiempo por acto ("1", "2", …, "I") en ms. */
  actSplits: Record<string, number>
  characterLevel?: number
  characterName?: string
  areaId?: string
  areaLevel?: number
  zoneName?: string
  /** Splits del run: página completada ("pg12") -> tiempo acumulado en ms (ver speedrun.ts). */
  splits: Record<string, number>
  /** Se ha entrado en la primera zona del run y se espera al fin de la pantalla de carga para empezar a contar. */
  startPending?: number
  /** Pausa del cronómetro: momento en que se pausó y tiempo total pausado. */
  pausedAt?: number
  pausedMs?: number
  /** Pausa a mano o por el menú del juego (modo streamer). */
  pauseReason?: PauseReason
  /** Tiempo final del run de speedrun (al pasar el último split). */
  finished?: number
  /** Opciones del speedrun, PB y mejores segmentos (se conservan al reiniciar). */
  speedrun: SpeedrunData
}

export function initialState(prev?: Partial<LevelingState>): LevelingState {
  return {
    page: 0,
    guideRev: GUIDE_REV,
    leagueStart: prev?.leagueStart ?? true,
    optionals: prev?.optionals ?? false,
    actSplits: {},
    splits: {},
    speedrun: prev?.speedrun ?? defaultSpeedrun(),
  }
}

/** Siguiente página visible a partir de `from` (incluida). */
export function nextVisible(pages: GuidePage[], from: number): number {
  for (let i = Math.max(0, from); i < pages.length; i++) if (pages[i].visible) return i
  return Math.min(Math.max(0, from), pages.length - 1)
}
export function prevVisible(pages: GuidePage[], from: number): number {
  for (let i = Math.min(from, pages.length - 1); i >= 0; i--) if (pages[i].visible) return i
  return nextVisible(pages, 0)
}

/** Cuántas páginas visibles se miran hacia delante (por si se salta algún paso). */
const LOOKAHEAD = 3

export function onAreaEntered(
  pages: GuidePage[],
  state: LevelingState,
  areaId: string,
  areaLevel: number | undefined,
  now = Date.now(),
  /** Variante de la guía (guía y opciones), para el PB del speedrun. */
  variant = '',
): LevelingState {
  const id = areaId.toLowerCase()
  let next: LevelingState = { ...state, areaId: id, areaLevel, actSplits: { ...state.actSplits } }

  // Timers por acto.
  const act = actOf(id)
  if (act && act !== state.currentAct) {
    if (state.currentAct && state.actStartedAt !== undefined && next.actSplits[state.currentAct] === undefined) {
      next.actSplits[state.currentAct] = now - state.actStartedAt
    }
    next.currentAct = act
    next.actStartedAt = now
  }
  // El run empieza cuando acaba la pantalla de carga de la primera zona (onZoneLoaded), no al generarla.
  // Si el juego no escribe esa línea, empieza en la siguiente zona con la hora de entrada en la primera.
  if (act && next.runStartedAt === undefined) {
    if (next.startPending !== undefined) {
      next.runStartedAt = next.startPending
      next.startPending = undefined
    } else next.startPending = now
  }

  // Avance de página.
  let i = nextVisible(pages, state.page)
  for (let seen = 0; i < pages.length && seen <= LOOKAHEAD; i++) {
    if (!pages[i].visible) continue
    if (pages[i].target === id) {
      // Las páginas hasta esta quedan completadas: splits del speedrun.
      next = completePages(pages, next, state.page, i, variant, now)
      next.page = nextVisible(pages, i + 1)
      return next
    }
    seen++
  }
  // La zona no está en los próximos pasos: la guía se ha quedado atrás (o es un personaje nuevo).
  const far = resyncPage(pages, state.page, id)
  if (far !== null) next.page = far
  return next
}

/** Primera zona de la campaña: entrar en ella es empezar un personaje nuevo. */
const CAMPAIGN_START = 'g1_1'
/** Pasos del principio en los que volver a la primera zona no se toma como personaje nuevo. */
const NEW_CHARACTER_MARGIN = 6
/** Pueblos y escondites: se visitan en cualquier momento, así que no sirven para saber por dónde vas. */
const isHub = (id: string) => /town|hideout/i.test(id)

/**
 * Recoloca la guía cuando la zona en la que entras no está en los próximos pasos:
 *  - Zona de más adelante en la guía (la guía se reinició o jugaste sin la app): salta al paso de después de
 *    la primera vez que la guía va a esa zona. Los pueblos y escondites no cuentan.
 *  - Primera zona de la campaña con la guía avanzada (personaje nuevo): vuelve al principio.
 *  - Zona de antes (vuelves a por algo): no se mueve.
 * Devuelve la página nueva o null si no hay que moverla.
 */
export function resyncPage(pages: GuidePage[], from: number, areaId: string): number | null {
  const id = areaId.toLowerCase()
  const first = nextVisible(pages, 0)
  // Al principio del acto 1 se puede volver a la primera zona: solo se reinicia con la guía ya avanzada.
  if (id === CAMPAIGN_START) return from > first + NEW_CHARACTER_MARGIN ? first : null
  if (isHub(id)) return null
  for (let i = Math.max(0, from); i < pages.length; i++) {
    if (pages[i].visible && pages[i].target === id) return nextVisible(pages, i + 1)
  }
  return null
}

/** Fin de una pantalla de carga: si el run estaba esperando, empieza ahora (ya puedes moverte). */
export function onZoneLoaded(state: LevelingState, now = Date.now()): LevelingState {
  if (state.startPending === undefined || state.runStartedAt !== undefined) return state
  return { ...state, runStartedAt: now, startPending: undefined }
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`
}
