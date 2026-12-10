<script setup lang="ts">
// Tutorial de la primera vez: recorre el menú y resalta cada herramienta con un foco. Se puede saltar en
// cualquier paso (o con Esc) y repetir desde Ayuda.
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { ChevronLeft, ChevronRight, X } from 'lucide-vue-next'
import { game, state, updateSettings } from '../store'
import { activePanel, menuModules, prettyKey } from '../modules'
import type { PanelId } from '../../../shared/settings'
import { tr } from '../../../shared/i18n'

const emit = defineEmits<{ close: [] }>()

interface Step {
  /** Sección que se abre y cuyo botón del menú se resalta. */
  panel?: PanelId
  /** Solo si esa sección existe para el juego elegido. */
  needs?: PanelId
  /** Resaltar todo el menú en vez de un botón. */
  rail?: boolean
  title: string
  body: string[]
}

const key = (k: keyof NonNullable<typeof state.settings>['hotkeys']) => prettyKey(state.settings?.hotkeys[k])

const ALL = computed<Step[]>(() => [
  {
    title: tr('Bienvenido a PoE Totally Tool'),
    body: [
      tr('Una app gratuita y de código abierto para {name}: guía de leveo encima del juego, precios, builds, crafteo y economía. Sin cuenta, sin anuncios y sin telemetría.', { name: game.value.name }),
      tr('Te enseño lo básico en un minuto. Puedes saltarlo cuando quieras y repetirlo desde Ayuda.'),
    ],
  },
  {
    rail: true,
    panel: 'home',
    title: tr('El menú'),
    body: [tr('Cada herramienta tiene su sección aquí. Inicio resume el estado: si el juego está abierto, si se lee el Client.txt y la liga elegida.')],
  },
  {
    title: tr('Encima del juego'),
    body: [
      tr('Pon el juego en ventana sin bordes (en las opciones gráficas del juego). Con {v} se muestra u oculta el overlay encima del juego.', { v: key('toggleOverlay') }),
      tr('Para saber cuánto vale un objeto, pon el ratón encima en el juego y pulsa {v}: busca en trade y en poe.ninja.', { v: key('priceCheck') }),
    ],
  },
  {
    panel: 'leveling',
    needs: 'leveling',
    title: tr('Leveo'),
    body: [
      tr('Una guía de campaña que avanza sola al cambiar de zona (lee el Client.txt del juego). Encima del juego, {v} abre Inicio con todas las herramientas y {v2} el esquema de la zona.', { v: key('home'), v2: key('layouts') }),
      tr('La caja de la guía encima del juego viene desactivada: actívala con «Mostrar la guía en el juego».'),
    ],
  },
  {
    panel: 'pob',
    needs: 'pob',
    title: 'Builds',
    body: [
      tr('Path of Building dentro de la app: pega un código de PoB o un enlace (Maxroll, pobb.in, poe.ninja…) y edita árbol, gemas y equipo con los cálculos reales.'),
      tr('La primera vez te pedirá descargar el motor de Path of Building (unos 48 MB).'),
    ],
  },
  {
    panel: 'craft',
    needs: 'craft',
    title: tr('Crafteo'),
    body: [tr('Prueba orbes, augurios, esencias y profanación sobre una base con los mods y tiers reales, y mira la probabilidad y el coste de conseguir lo que buscas.')],
  },
  {
    panel: 'market',
    needs: 'market',
    title: tr('Economía'),
    body: [tr('Los precios de poe.ninja de todo el mercado: moneda, augurios, esencias, runas, únicos… con su gráfica de los últimos 7 días.')],
  },
  {
    panel: 'economy',
    needs: 'economy',
    title: 'Balance',
    body: [
      tr('Cuánto vale lo que tienes en tus pestañas públicas. Escribe tu cuenta como Nombre#1234 (la verás en el juego o en pathofexile.com), elige qué pestañas contar y la app las valora.'),
    ],
  },
  {
    panel: 'regex',
    needs: 'regex',
    title: 'Regex',
    body: [tr('Genera búsquedas para el alijo (piedras guía, tablillas, vendedor…) y guárdalas con un atajo que las pega en la búsqueda del juego.')],
  },
  {
    panel: 'settings',
    title: tr('Ajustes'),
    body: [tr('Aquí cambias los atajos, la liga, la ruta del Client.txt si no se encuentra sola, la fuente y el fondo.')],
  },
  {
    panel: 'help',
    title: tr('¡Listo!'),
    body: [tr('En Ayuda tienes las preguntas frecuentes y puedes volver a ver este tutorial. ¡Buena suerte en Wraeclast!')],
  },
])

const available = computed(() => new Set(menuModules.value.map((m) => m.id)))
const steps = computed(() => ALL.value.filter((s) => (!s.needs || available.value.has(s.needs)) && (!s.panel || s.panel === 'home' || available.value.has(s.panel))))
const i = ref(0)
const step = computed(() => steps.value[Math.min(i.value, steps.value.length - 1)])
const last = computed(() => i.value >= steps.value.length - 1)

// ---------- foco sobre el botón del menú ----------
const box = ref<{ x: number; y: number; w: number; h: number } | null>(null)
function place() {
  const s = step.value
  const el = s.rail ? document.querySelector('.app .rail') : s.panel ? document.querySelector(`.app .rail [data-panel="${s.panel}"]`) : null
  if (!el) return (box.value = null)
  const r = el.getBoundingClientRect()
  const pad = s.rail ? 2 : 4
  box.value = { x: r.left - pad, y: r.top - pad, w: r.width + pad * 2, h: r.height + pad * 2 }
}
watch(
  step,
  (s) => {
    if (s.panel) activePanel.value = s.panel
    nextTick(place)
  },
  { immediate: true },
)

/** La tarjeta va a la derecha del foco, a su altura; sin foco, en el centro. */
const cardStyle = computed(() => {
  const b = box.value
  if (!b) return { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
  const top = Math.min(Math.max(16, b.y + b.h / 2 - 90), window.innerHeight - 280)
  return { left: `${b.x + b.w + 18}px`, top: `${top}px` }
})

async function finish() {
  emit('close')
  if (!state.settings?.tutorialDone) await updateSettings({ tutorialDone: true })
}
const next = () => (last.value ? finish() : i.value++)
const prev = () => i.value > 0 && i.value--

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') finish()
  else if (e.key === 'ArrowRight' || e.key === 'Enter') next()
  else if (e.key === 'ArrowLeft') prev()
  else return
  e.preventDefault()
  e.stopPropagation()
}
onMounted(() => {
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('resize', place)
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKey, true)
  window.removeEventListener('resize', place)
})
</script>

<template>
  <div class="tour">
    <div v-if="box" class="spot" :style="{ left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` }" />
    <div v-else class="dim" />

    <div class="card-t" :style="cardStyle" role="dialog" aria-modal="true" :aria-label="step.title">
      <button class="skip-x" :title="$t('Saltar tutorial (Esc)')" @click="finish"><X /></button>
      <h3 class="t">{{ step.title }}</h3>
      <span class="flourish" />
      <p v-for="(p, k) in step.body" :key="k">{{ p }}</p>
      <div class="dots">
        <button v-for="(_, k) in steps" :key="k" :class="{ on: k === i }" :title="`Paso ${k + 1}`" @click="i = k" />
        <span class="count">{{ i + 1 }} / {{ steps.length }}</span>
      </div>
      <div class="acts">
        <button v-if="!last" class="btn ghost sm" @click="finish">{{ $t('Saltar tutorial') }}</button>
        <span class="grow" />
        <button v-if="i > 0" class="btn sm" @click="prev"><ChevronLeft />{{ $t('Atrás') }}</button>
        <button class="btn primary sm" @click="next">{{ last ? $t('Empezar') : i === 0 ? $t('Empezar el tutorial') : $t('Siguiente') }}<ChevronRight v-if="!last" /></button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tour { position: fixed; inset: 0; z-index: 900; }
.dim { position: absolute; inset: 0; background: rgba(0, 0, 0, 0.62); }
.spot { position: absolute; border-radius: 12px; box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.62), 0 0 0 2px var(--gold), 0 0 22px rgba(232, 200, 115, 0.45); transition: all 0.25s ease; pointer-events: none; }
.card-t { position: absolute; width: min(400px, calc(100vw - 32px)); padding: 16px 18px 14px; border-radius: 12px; border: 1px solid rgba(201, 162, 75, 0.55); background: radial-gradient(120% 80% at 0% 0%, rgba(120, 30, 20, 0.3), transparent 60%), linear-gradient(180deg, #17130f, #0e0c0a); box-shadow: 0 18px 50px rgba(0, 0, 0, 0.7); transition: top 0.25s ease, left 0.25s ease; }
.t { margin: 0; font-family: var(--display); font-size: 19px; color: var(--gold-2); letter-spacing: 0.5px; }
.t::after { display: none; }
.card-t p { margin: 8px 0 0; line-height: 1.5; }
.t { padding-right: 24px; }
.count { margin-left: auto; color: var(--dim); font-size: 12px; }
.skip-x { position: absolute; top: 10px; right: 10px; background: transparent; border: 0; color: var(--muted); cursor: pointer; padding: 2px; }
.skip-x:hover { color: var(--text); }
.skip-x svg { width: 17px; height: 17px; }
.dots { display: flex; align-items: center; gap: 5px; margin-top: 14px; }
.dots button { width: 7px; height: 7px; padding: 0; border-radius: 50%; border: 0; background: var(--line-2); cursor: pointer; }
.dots button.on { background: var(--gold-2); box-shadow: 0 0 6px rgba(232, 200, 115, 0.6); }
.acts { display: flex; align-items: center; gap: 8px; margin-top: 12px; }
.acts svg { width: 15px; height: 15px; }
</style>
