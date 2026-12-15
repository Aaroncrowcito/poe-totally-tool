<script setup lang="ts">
// Precios al lado de cada fila de la lista de recompensas (Expedición), leídos de la pantalla con el OCR de
// Windows en el proceso principal. Las etiquetas no capturan el ratón: los clics van al juego.
import { onMounted, onUnmounted, ref } from 'vue'
import { api } from '../store'
import type { RewardPayload } from '../../../shared/rewardPrices'

// Iconos del juego (scripts/gen-item-art.mjs): Chaos Orb, Exalted Orb y Divine Orb.
const icons: Record<string, string> = {
  c: 'items/Currency_CurrencyRerollRare.webp',
  ex: 'items/Currency_CurrencyAddModToRare.webp',
  div: 'items/Currency_CurrencyModValues.webp',
}

const data = ref<RewardPayload>({ labels: [] })
let hideTimer: ReturnType<typeof setTimeout> | undefined
let off: (() => void) | undefined

onMounted(() => {
  off = api.onRewards((p) => {
    data.value = p
    clearTimeout(hideTimer)
    // Los avisos de "no se encontró" o de error se van solos.
    if (p.status === 'none' || p.status === 'error') hideTimer = setTimeout(() => (data.value = { labels: [] }), 3500)
  })
})
onUnmounted(() => {
  off?.()
  clearTimeout(hideTimer)
})
</script>

<template>
  <div class="reward-prices">
    <div
      v-for="(l, i) in data.labels"
      :key="i"
      :class="['tag', { unknown: !l.unit }]"
      :style="{ left: `${l.x}px`, top: `${l.y}px`, fontSize: `${Math.max(13, Math.min(22, l.h * 0.75))}px` }"
    >
      <img v-if="l.unit" :src="icons[l.unit]" alt="" />
      <span>{{ l.text }}</span>
    </div>
    <div v-if="data.status" :class="['pill', data.status]">
      <template v-if="data.status === 'searching'">{{ $t('Leyendo la lista de recompensas…') }}</template>
      <template v-else-if="data.status === 'none'">{{ $t('No se ve ninguna lista de recompensas en pantalla') }}</template>
      <template v-else>{{ $t('No se pudo leer la pantalla: {m}', { m: data.message ?? '' }) }}</template>
    </div>
  </div>
</template>

<style scoped>
.reward-prices { position: fixed; inset: 0; pointer-events: none; z-index: 40; }
.tag {
  position: absolute; transform: translateY(-50%); display: inline-flex; align-items: center; gap: 6px;
  padding: 3px 9px 3px 5px; border-radius: 6px; white-space: nowrap;
  background: rgba(12, 10, 8, 0.86); border: 1px solid rgba(201, 162, 75, 0.45); color: #f2e6c9;
  font-family: 'Fontin', var(--font); font-weight: 700; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.6);
}
.tag img { width: 1.35em; height: 1.35em; object-fit: contain; }
.tag.unknown { color: var(--muted); border-color: var(--line-2); padding-left: 9px; }
.pill {
  position: absolute; left: 50%; top: 9%; transform: translateX(-50%); padding: 7px 16px; border-radius: 999px;
  background: rgba(12, 10, 8, 0.9); border: 1px solid rgba(201, 162, 75, 0.5); color: var(--gold-2); font-size: 14px;
}
.pill.none, .pill.error { color: #e9b9a4; border-color: rgba(224, 122, 95, 0.55); }
</style>
