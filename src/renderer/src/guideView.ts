// Vista de la guía compartida por la caja compacta, el panel F2 y los layouts.
import { computed, onUnmounted, ref, watchEffect } from 'vue'
import { state } from './store'
import { elapsed, splitList, splitRows, sumOfBest } from '../../shared/speedrun'
import { guideVariantKey } from '../../shared/leveling'
import {
  actLabel,
  actOf,
  buildAreaIndex,
  buildHintIndex,
  flattenGuide,
  parseRecommendation,
  renderLine,
  titleCase,
  type GuideLine,
} from '../../shared/guide'
import { AREAS, ASSETS, DEFAULT_GUIDE, hasLayouts } from '../../shared/guideData'
import { tr } from '../../shared/i18n'

export const AREA_INDEX = buildAreaIndex(AREAS)
const HINT_INDEX = buildHintIndex(ASSETS.hints)

export const asset = (path: string) => `exile-ui/${path.split('/').map(encodeURIComponent).join('/')}`

export const guide = computed(() => state.settings?.customGuide ?? DEFAULT_GUIDE)
export const lv = computed(() => state.leveling!)
export const pages = computed(() =>
  flattenGuide(guide.value, { leagueStart: lv.value.leagueStart, optionals: lv.value.optionals }),
)
export const currentPage = computed(() => pages.value[lv.value.page])
export const visibleCount = computed(() => pages.value.filter((p) => p.visible).length)
export const visiblePosition = computed(
  () => pages.value.slice(0, lv.value.page + 1).filter((p) => p.visible).length,
)
export const isLastPage = computed(() => !pages.value.slice(lv.value.page + 1).some((p) => p.visible))

const currentAct = computed(() => actOf(lv.value.areaId) ?? actOf(currentPage.value?.target))

export function renderLines(lines: string[]): GuideLine[] {
  const ctx = { areas: AREA_INDEX, hints: HINT_INDEX, currentAct: currentAct.value }
  return lines.map((l) => renderLine(l, ctx))
}

export const currentLines = computed(() => renderLines(currentPage.value?.lines ?? []))

export const area = computed(() => (lv.value.areaId ? AREA_INDEX.get(lv.value.areaId) : undefined))
export const areaName = computed(() => area.value?.name ?? lv.value.zoneName ?? '')
export const actName = computed(() => actLabel(currentAct.value))
export const zoneHasLayouts = computed(() => hasLayouts(lv.value.areaId))

/** Nivel recomendado de la zona actual frente al nivel del personaje. */
export const levelStatus = computed(() => {
  const rec = parseRecommendation(area.value?.recommendation)
  const lvl = lv.value.characterLevel
  if (!rec || !lvl) return null
  const color = lvl >= rec.leave ? '#6fcf7f' : lvl >= rec.enter ? '#ffe14d' : lvl >= rec.enter - 2 ? '#ff9a3c' : '#e06c5f'
  return { rec, lvl, color, text: rec.enter === rec.leave ? `${rec.enter}` : `${rec.enter}–${rec.leave}` }
})

/** La caja se muestra en la campaña (o antes de entrar en ninguna zona), no en mapas ni hideouts. */
export const inCampaign = computed(() => !lv.value.areaId || !!actOf(lv.value.areaId))

// ---------- Speedrun ----------

/** Nombre de una zona para los splits ("Clearfell Encampment"). */
function zoneLabel(id: string): string {
  const name = AREA_INDEX.get(id)?.name ?? id
  const paren = name.indexOf(' (')
  return titleCase(paren > 0 ? name.slice(0, paren) : name)
}

/** Variante de la guía (igual que en el proceso principal): cada una tiene su PB. */
const variant = computed(() => guideVariantKey(!!state.settings?.customGuide, lv.value))

export const speedrun = computed(() => {
  const l = lv.value
  const sr = l.speedrun
  const id = `${variant.value}|${sr.mode}`
  const list = splitList(pages.value, sr.mode, zoneLabel)
  const pb = sr.pbs[id]
  const golds = sr.golds[id]
  const rows = splitRows(list, l.splits ?? {}, pb, golds)
  const current = rows.findIndex((r) => r.current)
  return {
    on: sr.on,
    mode: sr.mode,
    rows,
    current,
    pb,
    sumOfBest: sumOfBest(list, golds),
    started: l.runStartedAt !== undefined,
    paused: l.pausedAt !== undefined,
    menuPause: l.pauseReason === 'menu',
    /** Texto corto del motivo de la pausa. */
    pauseLabel: l.pauseReason === 'menu' ? tr('menú') : l.pauseReason === 'away' ? tr('fuera') : tr('pausa'),
    streamer: sr.streamer,
    finished: l.finished !== undefined,
  }
})

/** Reloj con décimas mientras el run está en marcha (se para solo al pausar o terminar). */
export function useRunClock(every = 100) {
  const t = ref(elapsed(lv.value))
  let timer: ReturnType<typeof setInterval> | undefined
  const tick = () => (t.value = elapsed(lv.value))
  const stop = watchEffect(() => {
    const l = lv.value
    tick()
    if (timer) clearInterval(timer)
    timer = undefined
    if (l.runStartedAt !== undefined && l.pausedAt === undefined && l.finished === undefined) timer = setInterval(tick, every)
  })
  onUnmounted(() => {
    stop()
    if (timer) clearInterval(timer)
  })
  return t
}
