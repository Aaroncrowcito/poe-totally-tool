<script setup lang="ts">
// Aviso de versión nueva en la barra superior: "Reiniciar y actualizar" (instalada) o "Descargar" (portable).
import { computed } from 'vue'
import { api, state } from '../store'
import { tr } from '../../../shared/i18n'

const u = computed(() => state.update)
const label = computed(() => {
  const s = u.value
  if (!s || s.state === 'none') return ''
  if (s.state === 'downloading') return `Descargando ${s.version ?? ''}${s.progress ? ` · ${s.progress}%` : '…'}`
  if (s.state === 'ready') return tr('Reiniciar y actualizar a {version}', { version: s.version })
  return tr('Versión {version} disponible · Descargar', { version: s.version })
})
const title = computed(() =>
  u.value?.state === 'ready'
    ? tr('La versión nueva ya está descargada: la app se cierra, se instala y se vuelve a abrir.')
    : u.value?.portable
      ? tr('Descarga el exe nuevo y úsalo en lugar de este (tus ajustes se conservan).')
      : tr('Se está descargando en segundo plano.'),
)
</script>

<template>
  <button v-if="label" :class="['chip', 'upd', u!.state]" :title="title" :disabled="u!.state === 'downloading'" @click="api.applyUpdate()">
    <span class="spark">◆</span>{{ label }}
  </button>
</template>

<style scoped>
.upd {
  cursor: pointer; font: inherit; font-size: 12px; color: #1a1408; font-weight: 700;
  background: var(--gold-grad); border: 1px solid #f6dd9a; box-shadow: 0 0 12px rgba(233, 200, 119, 0.35);
  animation: glow 2.4s ease-in-out infinite;
}
.upd:hover { filter: brightness(1.08); }
.upd.downloading { background: var(--bg-3); color: var(--gold-2); border-color: rgba(201, 162, 75, 0.45); box-shadow: none; animation: none; cursor: default; }
.spark { margin-right: 6px; font-size: 10px; }
@keyframes glow { 50% { box-shadow: 0 0 18px rgba(233, 200, 119, 0.6); } }
</style>
