<script setup lang="ts">
// Caja compacta encima del juego (como la de Exile UI). La ventana del overlay deja
// pasar los clics; el proceso principal la vuelve clicable cuando el cursor está
// sobre el rectángulo que esta caja le comunica.
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { api, game, mode, now, state, updateSettings } from '../store'
import { ATTR_COLOR, gems, nextGems, toggleTaken } from '../pob/gems'
import { setHitRegion } from '../hitRegions'
import { KIND_LABEL } from '../../../shared/gemPlan'
import { formatDuration } from '../../../shared/leveling'
import GuideLineView from './GuideLineView.vue'
import {
  actName,
  areaName,
  currentLines,
  isLastPage,
  levelStatus,
  lv,
  visibleCount,
  visiblePosition,
  zoneHasLayouts,
} from '../guideView'
import { tr } from '../../../shared/i18n'
import { gn } from '../i18n'

const props = defineProps<{ embedded?: boolean }>()

const bullets = computed(() => currentLines.value.filter((l) => !l.hint).length > 1)
const actTime = computed(() => (lv.value.actStartedAt !== undefined ? now.value - lv.value.actStartedAt : 0))
// Anclaje = centro del borde inferior: la caja crece hacia arriba y se queda pegada
// a la barra de experiencia aunque cada página tenga un número de líneas distinto.
const anchor = computed(() => state.settings!.guideBoxAnchor)
const scale = computed(() => state.settings!.guideBoxScale)

// --- zona clicable: se informa del rectángulo de la caja al proceso principal ---
const boxEl = ref<HTMLElement | null>(null)
const tracksRegion = mode === 'overlay' && !props.embedded
function reportRegion() {
  if (!tracksRegion || !boxEl.value) return
  setHitRegion('guide', boxEl.value)
}
let observer: ResizeObserver | null = null
onMounted(() => {
  if (!tracksRegion || !boxEl.value) return
  observer = new ResizeObserver(reportRegion)
  observer.observe(boxEl.value)
  window.addEventListener('resize', reportRegion)
  reportRegion()
})
onUnmounted(() => {
  observer?.disconnect()
  window.removeEventListener('resize', reportRegion)
  if (tracksRegion) setHitRegion('guide', null)
})

// --- arrastrar para mover ---
const dragging = ref(false)
const dragPos = ref<{ x: number; y: number } | null>(null)
let offset = { x: 0, y: 0 }
function startDrag(e: MouseEvent) {
  if (props.embedded) return
  const box = (e.currentTarget as HTMLElement).closest('.gbox') as HTMLElement
  const r = box.getBoundingClientRect()
  offset = { x: e.clientX - (r.left + r.width / 2), y: e.clientY - r.bottom }
  dragging.value = true
  if (tracksRegion) api.holdInteractive(true)
  window.addEventListener('mousemove', onDrag)
  window.addEventListener('mouseup', endDrag)
}
function onDrag(e: MouseEvent) {
  dragPos.value = {
    x: Math.min(97, Math.max(3, ((e.clientX - offset.x) / window.innerWidth) * 100)),
    y: Math.min(100, Math.max(12, ((e.clientY - offset.y) / window.innerHeight) * 100)),
  }
}
function endDrag() {
  window.removeEventListener('mousemove', onDrag)
  window.removeEventListener('mouseup', endDrag)
  if (dragging.value && tracksRegion) api.holdInteractive(false)
  dragging.value = false
  if (dragPos.value) updateSettings({ guideBoxAnchor: dragPos.value })
  dragPos.value = null
  // La caja ya está en su sitio nuevo: se actualiza la zona clicable.
  requestAnimationFrame(reportRegion)
}
onUnmounted(endDrag)

const style = computed(() => {
  if (props.embedded) return {}
  const p = dragPos.value ?? anchor.value
  return { left: `${p.x}%`, top: `${p.y}%`, fontSize: `${15 * scale.value}px` }
})

// Si la posición o el tamaño cambian desde Ajustes, la zona clicable se actualiza.
watch(style, () => nextTick(reportRegion))

const showGems = computed(() => game.value.features.pob && gems.show && nextGems.value.length > 0)
const gemTitle = (x: (typeof nextGems.value)[number]) =>
  tr('Con la próxima {uncut} (nivel {tier} o más) talla {gem}', { uncut: KIND_LABEL[x.kind].uncut, tier: x.gem!.tier, gem: gn(x.gem!.name) }) +
  (x.gem!.group ? tr(' (grupo: {group})', { group: x.gem!.group }) : '') +
  (x.after.length ? tr('.\nDespués: {list}', { list: x.after.map((g) => `${gn(g.name)} (T${g.tier})`).join(', ') }) : '') +
  tr('.\nClic: ya la tengo, pasa a la siguiente.')

const openPanel = () => api.openPanel('leveling')
const openLayouts = () => api.openPanel('layouts')
</script>

<template>
  <div ref="boxEl" :class="['gbox', { embedded }]" :style="style">
    <div class="head" :title="embedded ? '' : $t('Arrastra para mover')" @mousedown.prevent="startDrag">
      <span class="act">{{ actName || $t('Campaña') }}</span>
      <span v-if="areaName" class="zone">{{ areaName }}</span>
      <span v-if="lv.areaLevel" class="lvl">{{ $t('nv {areaLevel}', { areaLevel: lv.areaLevel }) }}</span>
      <span
        v-if="levelStatus"
        class="rec"
        :style="{ color: levelStatus.color }"
        :title="$t('Nivel recomendado {text} · tu personaje: {lvl}', { text: levelStatus.text, lvl: levelStatus.lvl })"
        >{{ $t('rec {text} · tú {lvl}', { text: levelStatus.text, lvl: levelStatus.lvl }) }}</span
      >
      <span class="grow"></span>
      <span v-if="lv.actStartedAt !== undefined" class="time">{{ formatDuration(actTime) }}</span>
    </div>

    <div class="lines">
      <GuideLineView v-for="(l, i) in currentLines" :key="`${lv.page}-${i}`" :line="l" :bullets="bullets" />
      <div v-if="isLastPage && !currentLines.length" class="done">{{ $t('¡Campaña completada!') }}</div>
    </div>

    <div v-if="showGems" class="gems">
      <span class="gl" :title="$t('Qué tallar con la próxima Uncut Gem de cada tipo, según tu build')">{{ $t('Uncut') }}</span>
      <button v-for="x in nextGems" :key="x.kind" class="gem" :title="gemTitle(x)" @click="toggleTaken(x.gem!.name)">
        <span class="gk">{{ KIND_LABEL[x.kind].es }}</span>
        <b :style="{ color: ATTR_COLOR[x.gem!.attr ?? ''] ?? '#d9d0c1' }">{{ $gn(x.gem!.name) }}</b>
        <span class="gt">T{{ x.gem!.tier }}</span>
      </button>
    </div>

    <div class="nav">
      <button :title="$t('Página anterior')" @click="api.stepGuide(-1)">‹</button>
      <button :title="$t('Abrir la guía completa (F2)')" @click="openPanel">?</button>
      <button :title="$t('Página siguiente')" @click="api.stepGuide(1)">›</button>
      <button v-if="zoneHasLayouts" class="lay" :title="$t('Layouts de esta zona (F3)')" @click="openLayouts">▦</button>
      <span class="grow"></span>
      <span class="pg">{{ visiblePosition }}/{{ visibleCount }}</span>
    </div>
  </div>
</template>

<style scoped>
.gbox {
  position: fixed; z-index: 50; width: 29em; transform: translate(-50%, -100%);
  background: rgba(0, 0, 0, 0.86); border: 1px solid #2c261f; border-radius: 4px;
  color: #f2ede6;
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.55); user-select: none;
}
.gbox.embedded { position: relative; width: auto; transform: none; font-size: 16px; }
.head {
  display: flex; gap: 8px; align-items: baseline; padding: 3px 10px;
  border-bottom: 1px solid #2c261f; font-size: 0.78em; color: #9a8d7c; cursor: move;
}
.embedded .head { cursor: default; }
.act { color: #d8a83c; font-weight: 600; }
.zone { color: #fec076; }
.lvl { color: #c9bca8; }
.time { font-family: Consolas, monospace; }
.lines { padding: 8px 12px 6px; display: flex; flex-direction: column; gap: 4px; }
.done { color: #6fcf7f; }
.gems { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; padding: 3px 8px 4px; border-top: 1px solid #1c1814; font-size: 0.8em; }
.gl { color: #9a8d7c; }
.gem { display: inline-flex; align-items: baseline; gap: 4px; background: rgba(255, 255, 255, 0.04); border: 1px solid #2c261f; border-radius: 3px; padding: 1px 6px; color: inherit; font: inherit; cursor: pointer; }
.gem:hover { border-color: #6b5a3a; background: rgba(255, 255, 255, 0.08); }
.gk { color: #9a8d7c; font-size: 0.9em; }
.gt { color: #9a8d7c; font-size: 0.85em; }
.nav { display: flex; align-items: center; gap: 2px; padding: 0 4px 3px; border-top: 1px solid #1c1814; }
.nav button {
  background: transparent; border: 1px solid #3a3127; color: #e8dfd2; border-radius: 3px;
  width: 24px; height: 20px; line-height: 1; cursor: pointer; font: inherit; font-size: 0.9em; padding: 0;
}
.nav button:hover { border-color: #d8a83c; color: #f0c867; }
.nav .lay { margin-left: 6px; color: #3ee6f0; }
.pg { font-size: 0.72em; color: #6f6455; padding-right: 4px; }
.grow { flex: 1; }
</style>
