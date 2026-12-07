<script setup lang="ts">
// Aviso al pasar del nivel de la versión activa de una carpeta de progresión: pasar a la siguiente
// versión o esperar (se vuelve a preguntar en la siguiente subida de nivel). Encima del juego y en la ventana.
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { ArrowRight, Clock } from 'lucide-vue-next'
import { api, mode } from '../store'
import { initPlans, plans } from '../plans'
import { setHitRegion } from '../hitRegions'

const el = ref<HTMLElement | null>(null)
const busy = ref(false)
const report = () => mode === 'overlay' && setHitRegion('plan-prompt', plans.prompt ? el.value : null)

onMounted(() => initPlans())
watch(() => plans.prompt, () => nextTick(report))
window.addEventListener('resize', report)
onUnmounted(() => {
  window.removeEventListener('resize', report)
  if (mode === 'overlay') setHitRegion('plan-prompt', null)
})

async function answer(accept: boolean) {
  busy.value = true
  try {
    plans.state = await api.plans.answer(accept)
    plans.prompt = null
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div v-if="plans.prompt" ref="el" :class="['plan-prompt', mode]" role="alertdialog">
    <div class="kicker">{{ $t('Nivel {n}', { n: plans.prompt.level }) }} · {{ plans.prompt.title }}</div>
    <div class="q">
      {{ $t('Has pasado el nivel de «{from}». ¿Pasas a la siguiente versión?', { from: plans.prompt.from }) }}
    </div>
    <div class="btns">
      <button class="btn primary sm" :disabled="busy" @click="answer(true)"><ArrowRight />{{ $t('Pasar a «{to}»', { to: plans.prompt.to }) }}</button>
      <button class="btn sm" :disabled="busy" @click="answer(false)"><Clock />{{ $t('Esperar por ahora') }}</button>
    </div>
  </div>
</template>

<style scoped>
.plan-prompt {
  position: fixed; left: 50%; top: 9%; transform: translateX(-50%); z-index: 950;
  min-width: 340px; max-width: 520px; padding: 12px 16px 14px; border-radius: 12px;
  background: rgba(18, 14, 10, 0.96); border: 1px solid rgba(201, 162, 75, 0.55);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.7), inset 0 0 0 1px rgba(255, 220, 150, 0.05);
  animation: pop 0.18s ease-out; pointer-events: auto;
}
.plan-prompt.window { top: 56px; }
@keyframes pop { from { opacity: 0; transform: translate(-50%, -8px); } }
.kicker { font-size: 11.5px; letter-spacing: 0.04em; color: var(--gold-2); text-transform: uppercase; }
.q { margin: 6px 0 10px; font-size: 14px; color: var(--text); }
.btns { display: flex; gap: 8px; flex-wrap: wrap; }
</style>
