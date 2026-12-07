<script setup lang="ts">
// Cronómetro de speedrun encima del juego, separado de la caja de la guía: solo el tiempo, con centésimas,
// en una placa con marco dorado como la interfaz de PoE2. Por defecto va encima del cinturón de frascos;
// se puede arrastrar a otro sitio. Verde = por delante de tu mejor run, rojo = por detrás, gris = en pausa.
import { computed, onMounted, onUnmounted, ref, watch, nextTick } from 'vue'
import { api, state, updateSettings } from '../store'
import { speedrun, useRunClock } from '../guideView'
import { setHitRegion } from '../hitRegions'
import { timerParts } from '../../../shared/speedrun'

const t = useRunClock(31)
const sr = speedrun
const parts = computed(() => timerParts(t.value))

/** Estado del color: como LiveSplit, comparando con el PB en el split actual. */
const tone = computed(() => {
  const s = sr.value
  if (!s.started) return 'idle'
  if (s.finished) return s.pb && s.pb.total >= t.value ? 'pb' : 'done'
  if (s.paused) return 'paused'
  const row = s.rows[s.current]
  const pbAt = row && s.pb?.splits[row.key]
  if (pbAt === undefined) return 'run'
  // Por detrás si ya has pasado el tiempo del PB en este split o el split anterior fue más lento.
  const prev = s.rows[s.current - 1]
  if (t.value > pbAt || (prev?.delta ?? 0) > 0) return 'behind'
  return 'ahead'
})

// --- zona clicable y arrastrar ---
const el = ref<HTMLElement | null>(null)
const report = () => setHitRegion('timer', el.value)
let observer: ResizeObserver | null = null
onMounted(() => {
  observer = new ResizeObserver(report)
  if (el.value) observer.observe(el.value)
  window.addEventListener('resize', report)
  report()
})
onUnmounted(() => {
  observer?.disconnect()
  window.removeEventListener('resize', report)
  endDrag()
  setHitRegion('timer', null)
})

const anchor = computed(() => state.settings!.speedrunTimerAnchor)
const scale = computed(() => state.settings!.speedrunTimerScale)
const dragPos = ref<{ x: number; y: number } | null>(null)
let offset = { x: 0, y: 0 }
function startDrag(e: MouseEvent) {
  const r = el.value!.getBoundingClientRect()
  offset = { x: e.clientX - r.left, y: e.clientY - r.bottom }
  api.holdInteractive(true)
  dragging = true
  window.addEventListener('mousemove', onDrag)
  window.addEventListener('mouseup', endDrag)
}
function onDrag(e: MouseEvent) {
  dragPos.value = {
    x: Math.min(95, Math.max(0, ((e.clientX - offset.x) / window.innerWidth) * 100)),
    y: Math.min(100, Math.max(5, ((e.clientY - offset.y) / window.innerHeight) * 100)),
  }
}
let dragging = false
function endDrag() {
  window.removeEventListener('mousemove', onDrag)
  window.removeEventListener('mouseup', endDrag)
  if (dragging) api.holdInteractive(false)
  dragging = false
  if (!dragPos.value) return
  updateSettings({ speedrunTimerAnchor: dragPos.value })
  dragPos.value = null
  requestAnimationFrame(report)
}
const style = computed(() => {
  const p = dragPos.value ?? anchor.value
  return { left: `${p.x}%`, top: `${p.y}%`, fontSize: `${16 * scale.value}px` }
})
watch(style, () => nextTick(report))
</script>

<template>
  <div ref="el" :class="['ot', tone]" :style="style" :title="$t('Arrastra para mover el cronómetro')" @mousedown.prevent="startDrag">
    <span class="gem l"></span>
    <span class="time"><span class="main">{{ parts.main }}</span><span class="frac">.{{ parts.frac }}</span></span>
    <span class="gem r"></span>
    <span v-if="sr.paused" class="tag">{{ sr.pauseLabel }}</span>
  </div>
</template>

<style scoped>
.ot {
  position: fixed; z-index: 60; transform: translate(0, -100%);
  display: flex; align-items: center; justify-content: center;
  min-width: 7.2em; padding: 0.1em 1.15em 0.16em;
  background:
    radial-gradient(120% 140% at 50% 0%, rgba(70, 54, 30, 0.35), transparent 60%),
    linear-gradient(180deg, rgba(22, 18, 13, 0.94), rgba(7, 6, 5, 0.94));
  border: 1px solid #4d3f27; border-radius: 2px;
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.85),
    inset 0 0 0 1px rgba(201, 162, 75, 0.12),
    inset 0 0 14px rgba(0, 0, 0, 0.9),
    0 4px 16px rgba(0, 0, 0, 0.65);
  cursor: move; user-select: none;
}
/* Filetes dorados arriba y abajo, como los separadores de la interfaz del juego. */
.ot::before, .ot::after {
  content: ''; position: absolute; left: 0.9em; right: 0.9em; height: 1px;
  background: linear-gradient(90deg, transparent, #7a6233 18%, #e9c877 50%, #7a6233 82%, transparent);
}
.ot::before { top: 2px; }
.ot::after { bottom: 2px; opacity: 0.7; }
/* Rombos en los laterales. */
.gem {
  position: absolute; top: 50%; width: 0.42em; height: 0.42em; transform: translate(-50%, -50%) rotate(45deg);
  background: linear-gradient(135deg, #f6dd9a, #a9832f); box-shadow: 0 0 6px rgba(233, 200, 119, 0.45);
  border: 1px solid #2a2114;
}
.gem.l { left: 0; }
.gem.r { left: 100%; }

.time { font-family: 'Fontin', var(--font); font-weight: 700; line-height: 1; letter-spacing: 0.02em; font-variant-numeric: tabular-nums; white-space: nowrap; filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.95)); }
.main { font-size: 2.3em; }
.frac { font-size: 1.35em; margin-left: 0.04em; }
.time { background: var(--tone); -webkit-background-clip: text; background-clip: text; color: transparent; }
.idle { --tone: linear-gradient(180deg, #a59a88, #6f6455); }
.run { --tone: linear-gradient(180deg, #fff3c4 0%, #f0cf7a 38%, #c9a24b 70%, #8f6b26 100%); }
.ahead { --tone: linear-gradient(180deg, #dcffd0 0%, #8fe07a 40%, #4fb34a 75%, #2f7d31 100%); }
.behind { --tone: linear-gradient(180deg, #ffd8cf 0%, #f08a78 40%, #d1503f 75%, #8f2a22 100%); }
.paused { --tone: linear-gradient(180deg, #c9c2b6, #8a8274); }
.done { --tone: linear-gradient(180deg, #e8e0d0, #a99d88); }
.pb { --tone: linear-gradient(180deg, #fff6c8 0%, #ffd34d 45%, #e0a51c 80%, #9c6c0c 100%); }
.pb .time, .ahead .time, .run .time { filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.95)) drop-shadow(0 0 8px rgba(233, 200, 119, 0.18)); }

.tag {
  position: absolute; top: -0.85em; right: 0.9em; padding: 0 0.45em; font-size: 0.62em; letter-spacing: 0.12em; text-transform: uppercase;
  color: #a9c4ff; background: #0b0a09; border: 1px solid #3a3127; border-radius: 2px;
}
</style>
