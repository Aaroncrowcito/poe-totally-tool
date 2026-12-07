<script setup lang="ts">
// Probar un objeto copiado (del juego con Ctrl+C, o texto con el mismo formato) en tu build.
import { computed, ref, watch } from 'vue'
import { ClipboardPaste } from 'lucide-vue-next'
import { api, state } from '../../store'
import { prettyKey } from '../../modules'
import { pob } from '../../pob/state'
import { KEY_STATS, RARITY_COLOR, slotLabel, statLabel } from '../../pob/labels'
import { formatPob, type PobItemCompare } from '../../../../shared/pob'
import ChangeList from './ChangeList.vue'
import { tr } from '../../../../shared/i18n'

const props = defineProps<{ itemText?: string; error?: string; openCount: number }>()

const text = ref('')
const busy = ref(false)
const error = ref('')
const result = ref<PobItemCompare | null>(null)
const target = computed(() => pob[pob.itemAgainst])

async function compare() {
  error.value = ''
  result.value = null
  if (!target.value) return (error.value = pob.itemAgainst === 'current' ? tr('Primero importa tu personaje en la pestaña Importar.') : tr('Primero importa la guía en la pestaña Importar.'))
  if (!text.value.trim()) return
  busy.value = true
  try {
    result.value = await api.pob.compareItem(target.value.xml, text.value)
  } catch (e) {
    error.value = String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  } finally {
    busy.value = false
  }
}

async function pasteClipboard() {
  text.value = await navigator.clipboard.readText()
  compare()
}

watch(
  () => props.openCount,
  () => {
    if (props.error) error.value = props.error
    if (props.itemText) {
      text.value = props.itemText
      compare()
    }
  },
  { immediate: true },
)
watch(() => pob.itemAgainst, () => text.value && compare())

const KEY_IDS = KEY_STATS.flatMap((k) => k.stats)
/** Resumen de los cambios clave de un hueco: "+12% DPS · +300 EHP · -5% fuego". */
function headline(changes: PobItemCompare['slots'][number]['changes']) {
  return changes
    .filter((c) => KEY_IDS.includes(c.stat))
    .slice(0, 6)
    .map((c) => {
      const pct = c.before !== 0 && !c.fmt.includes('%') ? ` (${c.after / c.before >= 1 ? '+' : ''}${((c.after / c.before - 1) * 100).toFixed(1)}%)` : ''
      return { text: `${formatPob(c.diff, c.fmt, c.pc, true)}${pct} ${statLabel(c.label)}`, good: c.better }
    })
}
const itemName = computed(() => (result.value ? result.value.item.title || result.value.item.name.split(',')[0] : ''))
</script>

<template>
  <div>
    <div class="card">
      <div class="row wrap">
        <span class="muted small grow">
          {{ $t('En el juego pasa el ratón por encima de un objeto y pulsa') }} <b>{{ prettyKey(state.settings?.hotkeys.pobCompare) }}</b>{{ $t(', o cópialo con Ctrl+C y pégalo aquí.') }}
        </span>
        <span class="muted small">{{ $t('Comparar con') }}</span>
        <div class="seg">
          <button :class="{ on: pob.itemAgainst === 'current' }" @click="pob.itemAgainst = 'current'">{{ $t('Mi personaje') }}</button>
          <button :class="{ on: pob.itemAgainst === 'guide' }" @click="pob.itemAgainst = 'guide'">{{ $t('La guía') }}</button>
        </div>
      </div>
      <textarea v-model="text" rows="6" :placeholder="$t('Item Class: Helmets Rarity: Rare …')" @keydown.ctrl.enter="compare" />
      <div class="row" style="margin-top: 8px">
        <button class="btn primary" :disabled="busy || !text.trim()" @click="compare">{{ busy ? $t('Calculando…') : $t('Comparar') }}</button>
        <button class="btn" @click="pasteClipboard"><ClipboardPaste />{{ $t('Pegar y comparar') }}</button>
        <span v-if="target" class="muted small">{{ $t('con {label}', { label: target.label }) }}</span>
      </div>
      <p v-if="error" class="error small">{{ error }}</p>
    </div>

    <template v-if="result">
      <h3>
        <span :style="{ color: RARITY_COLOR[result.item.rarity] }">{{ itemName }}</span>
        <span class="muted small"> {{ $gn(result.item.base) }}</span>
      </h3>
      <p v-if="!result.slots.length" class="muted">{{ $t('Este objeto no cabe en ningún hueco activo de la build.') }}</p>
      <div v-for="s in result.slots" :key="s.slot" class="card slot">
        <div class="row wrap">
          <b class="slotname">{{ slotLabel(s.slot) }}</b>
          <span class="muted small grow">
            {{ $t('en lugar de') }}
            <span :style="{ color: RARITY_COLOR[s.current?.rarity ?? ''] }">{{ s.current ? s.current.title || s.current.name.split(',')[0] : $t('hueco vacío') }}</span>
          </span>
        </div>
        <div class="headline">
          <span v-for="h in headline(s.changes)" :key="h.text" :class="['pill', h.good ? 'good' : 'bad']">{{ h.text }}</span>
        </div>
        <ChangeList :changes="s.changes" />
        <template v-if="s.minionChanges?.length">
          <p class="muted small">{{ $t('Esbirros') }}</p>
          <ChangeList :changes="s.minionChanges" />
        </template>
      </div>
    </template>
  </div>
</template>

<style scoped>
textarea { width: 100%; margin-top: 8px; resize: vertical; font-family: ui-monospace, Consolas, monospace; font-size: 12px; }
.seg { display: inline-flex; gap: 3px; padding: 3px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); }
.seg button { background: transparent; border: 0; color: var(--muted); font: inherit; padding: 3px 10px; border-radius: 7px; cursor: pointer; font-size: 13px; }
.seg button.on { background: var(--bg-4); color: var(--gold-2); box-shadow: inset 0 0 0 1px rgba(201, 162, 75, 0.35); }
.slot { margin-top: 10px; }
.slotname { font-family: 'Fontin SmallCaps', var(--font); color: var(--gold); font-size: 16px; }
.headline { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
.pill.good { color: var(--good); border-color: rgba(111, 207, 127, 0.4); }
.pill.bad { color: var(--bad); border-color: rgba(224, 108, 95, 0.4); }
.btn svg { width: 15px; height: 15px; }
</style>
