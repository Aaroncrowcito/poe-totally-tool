<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch, watchEffect } from 'vue'
import { ChevronDown, Maximize2, PanelRight, X } from 'lucide-vue-next'
import { api, game, initStore, mode, state, updateSettings } from './store'
import { FONTS } from '../../shared/settings'
import { themeFor } from '../../shared/themes'
import { activePanel, availableModules as available, overlayCentered, prettyKey, tutorialOpen, type ModuleDef } from './modules'
import Tutorial from './components/Tutorial.vue'
import LangSwitch from './components/LangSwitch.vue'
import { locale, syncLocale } from './i18n'
import GuideBox from './components/GuideBox.vue'
import OverlayTimer from './components/OverlayTimer.vue'
import UpdateChip from './components/UpdateChip.vue'
import UpdateCheck from './components/UpdateCheck.vue'
import GamePicker from './components/GamePicker.vue'
import PlanPromptBox from './components/PlanPromptBox.vue'
import RewardPrices from './components/RewardPrices.vue'
import { inCampaign } from './guideView'

// Fuente elegida en Ajustes para toda la interfaz.
watchEffect(() => {
  const f = state.settings?.font
  document.documentElement.style.setProperty('--font', FONTS[f ?? 'fontin-sc']?.css ?? FONTS['fontin-sc'].css)
})

// Tema: fondo con arte del juego, oscurecido según Ajustes.
const theme = computed(() => themeFor(game.value.id, state.settings?.themes?.[game.value.id]))
const artStyle = computed(() =>
  theme.value
    ? {
        backgroundImage: `url("themes/${theme.value.file}")`,
        backgroundPosition: theme.value.position ?? '50% 50%',
        '--dim': String(state.settings?.bgDim ?? 0.55),
      }
    : {},
)

const ready = ref(false)
const visible = ref(mode === 'window')
const payload = shallowRef<any>(undefined)
// Cambia en cada apertura para que el panel reaccione aunque el payload sea igual.
const openCount = ref(0)
const pickingGame = ref(false)
const contentEl = ref<HTMLElement | null>(null)
// Al cambiar de sección, se empieza arriba.
watch(activePanel, () => nextTick(() => contentEl.value?.scrollTo({ top: 0 })))

if (mode === 'overlay') activePanel.value = 'leveling'

const menu = computed(() => available.value.filter((m) => !m.hidden))
const isOn = (m: ModuleDef) => m.id === current.value.id || m.id === current.value.parent
const current = computed(() => available.value.find((m) => m.id === activePanel.value) ?? available.value[0])
const needsGame = computed(() => mode === 'window' && (!state.settings?.game || pickingGame.value))

function select(id: typeof activePanel.value) {
  activePanel.value = id
  payload.value = undefined
}

/** Encima del juego: pasar de panel a la derecha a ventana completa en el centro, y al revés. */
function toggleLayout() {
  updateSettings({ overlayLayout: overlayCentered.value ? 'side' : 'center' })
}

function close() {
  if (mode === 'overlay') {
    visible.value = false
    api.hideOverlay()
  }
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (pickingGame.value && state.settings?.game) pickingGame.value = false
    else close()
  }
}

const TUTORIAL_KEY = 'poe-companion.tutorialSeen'
const offs: (() => void)[] = []
onMounted(async () => {
  await initStore()
  syncLocale(() => state.settings?.locale)
  ready.value = true
  // La primera vez (con el juego ya elegido) se enseña el tutorial.
  // Queda marcado como visto al enseñarlo: si se cierra la ventana a medias no vuelve a salir (está en Ayuda).
  // Si la ventana se va a recargar por el idioma, se espera a después de la recarga.
  // También se apunta en la ventana (localStorage), por si el archivo de ajustes no se llega a guardar.
  const seen = localStorage.getItem(TUTORIAL_KEY) === '1'
  if (mode === 'window' && state.settings && state.settings.locale === locale.value) {
    if (!state.settings.tutorialDone && !seen) tutorialOpen.value = true
    if (!seen) localStorage.setItem(TUTORIAL_KEY, '1')
    if (!state.settings.tutorialDone) updateSettings({ tutorialDone: true }).catch(() => {})
  }
  offs.push(
    api.onPanelShow(({ panel, payload: p }) => {
      activePanel.value = panel
      payload.value = p
      openCount.value++
      visible.value = true
      pickingGame.value = false
    }),
    api.onPanelHide(() => {
      if (mode === 'overlay') visible.value = false
    }),
  )
  window.addEventListener('keydown', onKey)
})
onUnmounted(() => {
  offs.forEach((f) => f())
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div v-if="ready" :class="['root', mode, { themed: !!theme }]">
    <!-- ===== Overlay encima del juego ===== -->
    <template v-if="mode === 'overlay'">
      <!-- Caja de la guía: visible encima del juego aunque el overlay esté cerrado. -->
      <GuideBox v-if="!visible && state.settings?.guideOverlay && game.features.leveling && inCampaign" />
      <!-- Cronómetro de speedrun: aparte de la caja, encima de los frascos. -->
      <OverlayTimer v-if="!visible && state.leveling?.speedrun?.on && game.features.leveling" />
      <!-- Precios al lado de la lista de recompensas de Expedición (OCR de la pantalla). -->
      <RewardPrices v-if="state.settings?.game === 'poe2'" />
      <!-- Aviso de la carpeta de progresión al pasar de nivel. -->
      <PlanPromptBox v-if="state.settings?.game === 'poe2'" />

      <!-- El price check se abre con el inventario a la vista: el panel se pone a su izquierda. -->
      <!-- El price check va siempre al lado del inventario, también con la ventana en el centro. -->
      <div
        v-if="visible"
        :class="['backdrop', activePanel === 'price' ? 'beside-inventory' : { centered: overlayCentered }]"
        @mousedown.self="close"
      >
        <section class="shell" @mousedown.stop>
          <div v-if="theme" class="bg-art" :style="artStyle"></div>
          <nav class="rail">
            <button
              v-for="m in menu"
              :key="m.id"
              :class="['rail-btn', { on: isOn(m) }]"
              :title="m.hotkey && state.settings?.hotkeys[m.hotkey] ? `${m.label} (${prettyKey(state.settings?.hotkeys[m.hotkey])})` : m.label"
              @click="select(m.id)"
            >
              <component :is="m.icon" />
              <span>{{ m.label }}</span>
            </button>
            <span class="sep"></span>
            <button
              class="rail-btn"
              :title="overlayCentered ? $t('Mandar a la derecha') : $t('Ventana completa en el centro')"
              @click="toggleLayout"
            >
              <component :is="overlayCentered ? PanelRight : Maximize2" />
              <span>{{ overlayCentered ? $t('Derecha') : $t('Centro') }}</span>
            </button>
            <button class="rail-btn" :title="$t('Cerrar (Esc)')" @click="close"><X /><span>{{ $t('Cerrar') }}</span></button>
          </nav>
          <main ref="contentEl" class="content">
            <component :is="current.component" :payload="payload" :open-count="openCount" />
          </main>
        </section>
      </div>
    </template>

    <!-- ===== Ventana principal ===== -->
    <div v-else class="app">
      <div v-if="theme" class="bg-art" :style="artStyle"></div>
      <header class="titlebar">
        <div class="logo">
          <img class="mark" src="./assets/ui/logo-mark.svg" alt="" />
          {{ $t('PoE Totally Tool') }}
          <small v-if="state.update?.current" :title="$t('Versión de la app')">v{{ state.update.current }}</small>
        </div>
        <template v-if="state.settings?.game">
          <button class="chip game" :title="$t('Cambiar de juego')" @click="pickingGame = !pickingGame">
            {{ game.short }} <ChevronDown />
          </button>
          <UpdateCheck v-if="state.update?.state === 'none'" compact />
          <UpdateChip />
        </template>
      </header>

      <GamePicker v-if="needsGame" @picked="pickingGame = false" />

      <div v-else class="body">
        <nav class="rail">
          <template v-for="m in menu" :key="m.id">
            <template v-if="m.id === 'help'"><span class="sep"></span><LangSwitch /></template>
            <button
              :data-panel="m.id"
              :class="['rail-btn', { on: isOn(m) }]"
              :title="m.hotkey && state.settings?.hotkeys[m.hotkey] ? `${m.label} (${prettyKey(state.settings?.hotkeys[m.hotkey])})` : m.label"
              @click="select(m.id)"
            >
              <component :is="m.icon" />
              <span>{{ m.label }}</span>
            </button>
          </template>
        </nav>
        <main ref="contentEl" class="content">
          <div class="content-inner">
            <component :is="current.component" :payload="payload" :open-count="openCount" />
          </div>
        </main>
        <Tutorial v-if="tutorialOpen" @close="tutorialOpen = false" />
        <PlanPromptBox v-if="state.settings?.game === 'poe2'" />
      </div>
    </div>
  </div>
</template>
