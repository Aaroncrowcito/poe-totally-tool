<script setup lang="ts">
// Notas de la build: se guardan dentro de la propia build (como la pestaña Notes de PoB), así que
// viajan con el código al copiarlo.
import { ref, watch } from 'vue'
import { type BuildSlot } from '../../pob/state'
import { applyEdit, editBusy } from '../../pob/edit'
import type { PobSummary } from '../../../../shared/pob'

const props = defineProps<{ slot: BuildSlot; summary: PobSummary }>()
const text = ref(props.summary.notes ?? '')
const dirty = ref(false)
watch(() => props.summary.notes, (v) => {
  if (!dirty.value) text.value = v ?? ''
})
async function save() {
  if (!dirty.value) return
  dirty.value = false
  if ((props.summary.notes ?? '') !== text.value) await applyEdit(props.slot, [{ op: 'notes', text: text.value }])
}
</script>

<template>
  <div class="ne">
    <div class="top">
      <span class="muted small">{{ $t('Se guardan dentro de la build: van con el código de PoB al copiarlo o compartirlo.') }}</span>
      <span class="grow" />
      <span v-if="dirty" class="muted small">{{ $t('Sin guardar') }}</span>
      <span v-else-if="editBusy" class="muted small">{{ $t('Guardando…') }}</span>
      <button class="btn sm" :disabled="!dirty" @click="save">{{ $t('Guardar') }}</button>
    </div>
    <textarea v-model="text" rows="22" :placeholder="$t('Orden de nodos, gemas por acto, qué craftear, cosas que probar…')" @input="dirty = true" @blur="save" />
  </div>
</template>

<style scoped>
.ne { display: flex; flex-direction: column; gap: 8px; }
.top { display: flex; align-items: center; gap: 10px; }
textarea { width: 100%; resize: vertical; font-family: 'Fontin', var(--font); font-size: 14px; line-height: 1.45; min-height: 320px; }
</style>
