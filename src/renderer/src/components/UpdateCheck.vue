<script setup lang="ts">
// Botón "Buscar actualizaciones": mira en GitHub en el momento en lugar de esperar a la comprobación automática.
import { computed, ref } from 'vue'
import { RefreshCw } from 'lucide-vue-next'
import { api, state } from '../store'
import { tr } from '../../../shared/i18n'

defineProps<{ compact?: boolean }>()

const busy = ref(false)
const result = ref('')
let timer: ReturnType<typeof setTimeout> | undefined

async function run() {
  if (busy.value) return
  busy.value = true
  result.value = ''
  clearTimeout(timer)
  try {
    const s = await api.checkUpdate()
    state.update = s
    result.value =
      s.state === 'none'
        ? tr('Ya tienes la última versión')
        : s.state === 'downloading'
          ? tr('Hay una versión nueva: se está descargando')
          : tr('Versión {version} disponible', { version: s.version })
  } catch {
    result.value = tr('No se pudo comprobar (¿sin conexión?)')
  } finally {
    busy.value = false
    timer = setTimeout(() => (result.value = ''), 6000)
  }
}

const label = computed(() => (busy.value ? tr('Buscando…') : result.value || tr('Buscar actualizaciones')))
</script>

<template>
  <button :class="['upd-check', { compact, busy }]" :title="$t('Buscar actualizaciones')" :disabled="busy" @click="run">
    <RefreshCw :class="{ spin: busy }" />
    <span v-if="!compact || busy || result">{{ label }}</span>
  </button>
</template>

<style scoped>
.upd-check {
  display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: 12.5px; cursor: pointer;
  padding: 4px 10px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--muted);
  -webkit-app-region: no-drag;
}
.upd-check:hover:not(:disabled) { color: var(--gold-2); border-color: rgba(201, 162, 75, 0.5); }
.upd-check.compact { padding: 3px 7px; }
.upd-check :deep(svg) { width: 13px; height: 13px; }
.spin { animation: spin 0.9s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
