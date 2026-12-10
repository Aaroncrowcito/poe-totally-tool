<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { api, game, now, state, updateSettings } from '../store'
import { activePanel } from '../modules'
import LayoutsPanel from './LayoutsPanel.vue'
import { formatDuration } from '../../../shared/leveling'
import { actLabel, SECTION_LABELS, type RawGuide } from '../../../shared/guide'
import GuideBox from '../components/GuideBox.vue'
import GuideLineView from '../components/GuideLineView.vue'
import GemPlanCard from '../components/GemPlanCard.vue'
import SpeedrunCard from '../components/SpeedrunCard.vue'
import { lv, pages, renderLines } from '../guideView'
import { tr } from '../../../shared/i18n'

// Pestañas: la guía y los layouts de zonas (F3 abre directamente los layouts).
const tab = ref<'guide' | 'layouts'>(activePanel.value === 'layouts' ? 'layouts' : 'guide')
watch(activePanel, (p) => (tab.value = p === 'layouts' ? 'layouts' : 'guide'))

const runTime = computed(() => (lv.value.runStartedAt !== undefined ? now.value - lv.value.runStartedAt : 0))

const sections = computed(() => {
  const map = new Map<number, typeof pages.value>()
  for (const p of pages.value) {
    if (!p.visible) continue
    const list = map.get(p.section) ?? []
    list.push(p)
    map.set(p.section, list)
  }
  return [...map.entries()]
})

const openSection = ref<number | null>(null)
watch(
  () => pages.value[lv.value.page]?.section,
  (s) => (openSection.value = s ?? 0),
  { immediate: true },
)

const listEl = ref<HTMLElement | null>(null)
watch(
  () => lv.value.page,
  async () => {
    await nextTick()
    listEl.value?.querySelector('.page.current')?.scrollIntoView({ block: 'center' })
  },
  { immediate: true },
)

function reset() {
  if (confirm(tr('¿Volver al principio de la guía y reiniciar los tiempos?'))) api.resetLeveling()
}

// --- importar guía (formato Exile UI) ---
const importOpen = ref(false)
const importText = ref('')
const importMsg = ref<{ ok: boolean; text: string } | null>(null)
function importGuide() {
  try {
    const g = JSON.parse(importText.value) as RawGuide
    const ok =
      Array.isArray(g) &&
      g.every((s) => Array.isArray(s) && s.every((p) => Array.isArray(p) || (p && Array.isArray((p as any).lines))))
    if (!ok) throw new Error(tr('No tiene el formato de guía de Exile UI (lista de actos → páginas → líneas).'))
    updateSettings({ customGuide: g })
    api.resetLeveling()
    importMsg.value = { ok: true, text: `Guía importada (${g.flat().length} páginas).` }
    importText.value = ''
  } catch (e: any) {
    importMsg.value = { ok: false, text: e.message }
  }
}
function restoreGuide() {
  updateSettings({ customGuide: null })
  api.resetLeveling()
  importMsg.value = { ok: true, text: 'Guía por defecto restaurada.' }
}
</script>

<template>
  <div>
    <div class="head">
      <h2>{{ $t('Leveo') }}</h2>
      <button
        :class="['btn', 'sm', 'overlay-toggle', { primary: !state.settings!.guideOverlay }]"
        :title="$t('La caja de la guía encima del juego. Se activa y desactiva aquí, en el icono de la bandeja o en Ajustes.')"
        @click="updateSettings({ guideOverlay: !state.settings!.guideOverlay })"
      >
        {{ state.settings!.guideOverlay ? $t('Quitar la guía del juego') : $t('Mostrar la guía en el juego') }}
      </button>
      <div v-if="game.features.layouts" class="tabs">
        <button :class="{ on: tab === 'guide' }" @click="tab = 'guide'">{{ $t('Guía') }}</button>
        <button :class="{ on: tab === 'layouts' }" @click="tab = 'layouts'">{{ $t('Layouts de zonas') }}</button>
      </div>
    </div>
    <LayoutsPanel v-if="tab === 'layouts'" embedded />
    <template v-else>
    <p v-if="!state.logPath" class="error">
      {{ $t('No encuentro') }} <span class="kbd">{{ $t('Client.txt') }}</span>{{ $t('. Indica su ruta en Ajustes para que la guía avance sola.') }}
    </p>

    <GuideBox embedded />

    <div class="row wrap opts">
      <label class="row"><input type="checkbox" :checked="lv.leagueStart" @change="api.setGuideOptions({ leagueStart: ($event.target as HTMLInputElement).checked })" /> {{ $t('Inicio de liga') }}</label>
      <label class="row"><input type="checkbox" :checked="lv.optionals" @change="api.setGuideOptions({ optionals: ($event.target as HTMLInputElement).checked })" /> {{ $t('Pasos opcionales') }}</label>
      <label class="row" :title="$t('Cronómetro con splits por jefe o por acto, contra tu mejor run. Sale también en la caja encima del juego.')"><input type="checkbox" :checked="lv.speedrun.on" @change="api.speedrun({ on: ($event.target as HTMLInputElement).checked })" /> {{ $t('Cronómetro de speedrun') }}</label>
      <span class="grow"></span>
      <span v-if="lv.characterName" class="muted small">{{ $t('{characterName} · nv {characterLevel}', { characterName: lv.characterName, characterLevel: lv.characterLevel }) }}</span>
    </div>
    <p class="muted small" style="margin: 2px 0 0">
      <b>{{ $t('Inicio de liga') }}</b>{{ $t(': ruta para tu primer personaje (vendedores, recompensas). Desactívalo en personajes posteriores (twink) para una ruta más directa.') }}
    </p>

    <div class="row wrap times">
      <span>{{ $t('Total') }} <b>{{ formatDuration(runTime) }}</b></span>
      <span v-for="(ms, act) in lv.actSplits" :key="act" class="muted">{{ actLabel(String(act)) }} {{ formatDuration(ms) }}</span>
      <span class="grow"></span>
      <button class="btn sm ghost" @click="reset">{{ $t('Reiniciar') }}</button>
    </div>

    <SpeedrunCard v-if="lv.speedrun.on" />

    <GemPlanCard v-if="game.features.pob" />

    <div ref="listEl">
      <div v-for="[section, list] in sections" :key="section" class="section">
        <button class="sec-head" @click="openSection = openSection === section ? null : section">
          <span>{{ SECTION_LABELS[section] ?? $t('Sección {v}', { v: section + 1 }) }}</span>
          <span class="muted small">{{ $t('{length} páginas', { length: list.length }) }}</span>
        </button>
        <template v-if="openSection === section">
          <div
            v-for="p in list"
            :key="p.index"
            :class="['page', { done: p.index < lv.page, current: p.index === lv.page }]"
            :title="$t('Ir a esta página')"
            @click="api.setGuidePage(p.index)"
          >
            <GuideLineView v-for="(l, i) in renderLines(p.lines)" :key="i" :line="l" :bullets="p.lines.length > 1" />
          </div>
        </template>
      </div>
    </div>

    <h3>{{ $t('Guía') }}</h3>
    <div class="row wrap">
      <span class="muted small grow">
        {{ state.settings!.customGuide ? $t('Usando una guía importada.') : $t('Guía por defecto de Exile UI (PoE2).') }}
      </span>
      <button class="btn sm" @click="importOpen = !importOpen">{{ $t('Importar guía…') }}</button>
      <button v-if="state.settings!.customGuide" class="btn sm ghost" @click="restoreGuide">{{ $t('Restaurar por defecto') }}</button>
    </div>
    <div v-if="importOpen" style="margin-top: 8px">
      <p class="muted small">{{ $t('Pega una guía en formato Exile UI (JSON). Las guías exportadas desde Exile UI son compatibles.') }}</p>
      <textarea v-model="importText" rows="6" :placeholder="$t('[[[\u0022kill the_bloated_miller\u0022, \u0022enter areaidg1_town ;; clearfell encampment\u0022], …]]')"></textarea>
      <button class="btn" style="margin-top: 6px" :disabled="!importText.trim()" @click="importGuide">{{ $t('Importar') }}</button>
    </div>
    <p v-if="importMsg" :class="['small', importMsg.ok ? 'ok' : 'error']">{{ importMsg.text }}</p>

    <p class="muted small credits">
      {{ $t('Guía, iconos y layouts de') }} <a href="#" @click.prevent="api.openExternal('https://github.com/Lailloken/Exile-UI')">{{ $t('Exile UI') }}</a>
      {{ $t('(Lailloken, licencia MIT), derivada de la guía de campaña de u/xebtria.') }}
    </p>
    </template>
  </div>
</template>

<style scoped>
.head { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; margin-bottom: 10px; }
.head h2 { margin: 0; }
.tabs { display: flex; gap: 4px; padding: 3px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); }
.tabs button {
  background: transparent; border: 0; color: var(--muted); font: inherit; padding: 5px 14px; border-radius: 7px; cursor: pointer;
}
.tabs button:hover { color: var(--text); }
.tabs button.on { background: var(--bg-4); color: var(--gold-2); box-shadow: inset 0 0 0 1px rgba(201, 162, 75, 0.35); }
.opts { margin-top: 12px; gap: 16px; }
.opts label { gap: 6px; cursor: pointer; }
.times { margin: 10px 0 4px; gap: 14px; font-size: 13px; font-family: Consolas, monospace; }
.section { margin-top: 8px; }
.sec-head {
  width: 100%; display: flex; justify-content: space-between; align-items: baseline;
  background: var(--bg-2); border: 1px solid var(--line); border-radius: 6px; color: var(--gold-2);
  padding: 7px 10px; font: inherit; font-weight: 600; cursor: pointer;
}
.page { padding: 6px 10px; margin: 4px 0; border-radius: 6px; border-left: 3px solid transparent; cursor: pointer; font-size: 13px; background: var(--bg-1); }
.page:hover { background: var(--bg-3); }
.page.done { opacity: 0.4; }
.page.current { border-left-color: var(--gold); background: var(--bg-3); opacity: 1; }
.credits { margin-top: 18px; }
.credits a { color: var(--gold); }
</style>
