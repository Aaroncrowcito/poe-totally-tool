<script setup lang="ts">
// Equipo de la build: eliges un hueco (o un engarce de joya del árbol) y puedes pegar otro
// objeto copiado del juego, editar el texto del actual o quitarlo. Antes de equiparlo se ve
// cuánto cambia la build, calculado por PoB.
import { computed, ref, watch } from 'vue'
import { ClipboardPaste, Gem, Hammer, Pencil, Search, Trash2 } from 'lucide-vue-next'
import { api } from '../../store'
import { pob, treeOf, type BuildSlot } from '../../pob/state'
import { applyEdit, editBusy, editError } from '../../pob/edit'
import { slotLabel } from '../../pob/labels'
import type { PobChange, PobItem, PobSummary, PobTreeGeometry } from '../../../../shared/pob'
import Paperdoll from './Paperdoll.vue'
import ItemTooltip from './ItemTooltip.vue'
import ChangeList from './ChangeList.vue'
import CraftBench from './CraftBench.vue'
import UniqueAdvisor from './UniqueAdvisor.vue'
import RuneSockets from './RuneSockets.vue'
import { tr } from '../../../../shared/i18n'

const props = defineProps<{ slot: BuildSlot; summary: PobSummary }>()
const emit = defineEmits<{ reco: [] }>()

/** Hueco elegido: nombre de hueco o "node:<id>" para un engarce del árbol. */
const sel = ref<string>('Weapon 1')
const items = computed(() => props.summary.items)

// ---------- engarces de joya del árbol ----------
const geom = ref<PobTreeGeometry | null>(null)
watch(
  () => props.summary.tree.version,
  async (v) => {
    const b = pob[props.slot]
    if (b) geom.value = await treeOf(b, v).catch(() => null)
  },
  { immediate: true },
)
const sockets = computed(() => {
  if (!geom.value) return []
  const alloc = new Set(props.summary.tree.alloc)
  return geom.value.nodes
    .filter((n) => n.t === 'Socket' && alloc.has(n.id))
    .map((n) => ({ id: n.id, item: props.summary.jewels?.[String(n.id)] ?? null }))
})

const nodeId = computed(() => (sel.value.startsWith('node:') ? Number(sel.value.slice(5)) : null))
const current = computed<PobItem | null>(() =>
  nodeId.value != null ? sockets.value.find((s) => s.id === nodeId.value)?.item ?? null : items.value.find((i) => i.slot === sel.value) ?? null,
)
const canRune = computed(() => nodeId.value == null && !/^(Ring|Amulet|Belt|Flask|Charm)/.test(sel.value))
const selLabel = computed(() => (nodeId.value != null ? tr('Engarce de joya') : slotLabel(sel.value)))

// ---------- pegar / editar ----------
const text = ref('')
const mode = ref<'view' | 'paste' | 'edit' | 'craft' | 'uniques'>('view')
const showText = ref(false)
const changes = ref<PobChange[] | null>(null)
const testing = ref(false)
const localErr = ref('')
watch(sel, () => {
  mode.value = 'view'
  text.value = ''
  changes.value = null
  localErr.value = ''
})
watch(() => pob[props.slot]?.xml, () => {
  if (mode.value === 'view') changes.value = null
})

async function fromClipboard() {
  mode.value = 'paste'
  try {
    text.value = await navigator.clipboard.readText()
  } catch {
    /* sin permiso: que lo pegue a mano */
  }
  if (text.value.trim()) test()
}
function startEdit() {
  mode.value = 'edit'
  text.value = current.value?.raw ?? ''
  changes.value = null
}

let run = 0
async function test() {
  const b = pob[props.slot]
  if (!b || !text.value.trim()) return
  const id = ++run
  testing.value = true
  localErr.value = ''
  changes.value = null
  try {
    if (nodeId.value != null) {
      changes.value = null // las joyas se prueban al equiparlas
    } else {
      const r = await api.pob.compareItem(b.xml, text.value)
      const slots = Array.isArray(r.slots) ? r.slots : (Object.values(r.slots ?? {}) as typeof r.slots)
      const hit = slots.find((s) => s.slot === sel.value)
      if (id !== run) return
      if (!hit) localErr.value = tr('Ese objeto no cabe en {v}.', { v: selLabel.value.toLowerCase() })
      else changes.value = Array.isArray(hit.changes) ? hit.changes : (Object.values(hit.changes ?? {}) as PobChange[])
    }
  } catch (e) {
    if (id === run) localErr.value = String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  } finally {
    if (id === run) testing.value = false
  }
}
let debounce: ReturnType<typeof setTimeout> | null = null
watch(text, () => {
  if (mode.value === 'view') return
  if (debounce) clearTimeout(debounce)
  debounce = setTimeout(test, 450)
})

function tryUnique(raw: string) {
  mode.value = 'paste'
  text.value = raw
}

async function equip() {
  const ok = await applyEdit(props.slot, [nodeId.value != null ? { op: 'setItem', node: nodeId.value, raw: text.value } : { op: 'setItem', slot: sel.value, raw: text.value }])
  if (ok) {
    mode.value = 'view'
    text.value = ''
    changes.value = null
  }
}
async function remove() {
  if (!confirm(tr('¿Quitar el objeto de {v}?', { v: selLabel.value.toLowerCase() }))) return
  await applyEdit(props.slot, [nodeId.value != null ? { op: 'removeItem', node: nodeId.value } : { op: 'removeItem', slot: sel.value }])
}
</script>

<template>
  <div class="ie">
    <div class="left">
      <Paperdoll :items="items" :title="$t('Equipo')" :selected="nodeId == null ? sel : null" @select="(s) => (sel = s)" />
      <div v-if="sockets.length" class="jewels">
        <div class="jt">{{ $t('Joyas del árbol') }}</div>
        <button v-for="(s, i) in sockets" :key="s.id" :class="['jw', { sel: sel === 'node:' + s.id, empty: !s.item }]" @click="sel = 'node:' + s.id">
          <span class="dot" />{{ s.item ? $gn(s.item.title || s.item.name) : $t('Engarce {v} vacío', { v: i + 1 }) }}
        </button>
      </div>
    </div>

    <div class="right">
      <div class="rh">
        <h3>{{ selLabel }}</h3>
        <span class="grow" />
        <span v-if="editBusy" class="muted small">{{ $t('Calculando…') }}</span>
      </div>

      <template v-if="mode === 'view'">
        <ItemTooltip v-if="current" :item="current" inline />
        <RuneSockets v-if="current && canRune" :slot="slot" :slot-name="sel" :item="current" />
        <p v-else class="muted">{{ $t('Hueco vacío.') }}</p>
        <div class="acts">
          <button class="btn primary" @click="fromClipboard"><ClipboardPaste />{{ $t('Pegar objeto del juego') }}</button>
          <button v-if="nodeId == null" class="btn" @click="mode = 'craft'; changes = null"><Hammer />{{ $t('Craftear un raro') }}</button>
          <button v-if="nodeId == null" class="btn" @click="mode = 'uniques'"><Gem />{{ $t('Mejores únicos') }}</button>
          <button v-if="current" class="btn" @click="startEdit"><Pencil />{{ $t('Editar texto') }}</button>
          <button v-if="current" class="btn ghost" @click="remove"><Trash2 />{{ $t('Quitar') }}</button>
          <button v-if="slot === 'current' && nodeId == null" class="btn ghost" @click="emit('reco')"><Search />{{ $t('Buscar mejora en el trade') }}</button>
        </div>
        <p class="muted small help">
          {{ $t('En el juego pon el ratón encima de un objeto y pulsa Ctrl+C; luego «Pegar objeto del juego». Verás lo que cambia antes de equiparlo.') }}
        </p>
      </template>

      <template v-else-if="mode === 'uniques'">
        <UniqueAdvisor :slot="slot" :slot-name="sel" @test="tryUnique" />
        <div class="acts"><button class="btn ghost" @click="mode = 'view'">{{ $t('Volver') }}</button></div>
      </template>

      <template v-else>
        <template v-if="mode === 'craft'">
          <CraftBench :slot-name="sel" :current="current" @text="(t) => (text = t)" />
          <button class="link small" @click="showText = !showText">{{ $t('{v} el texto del objeto', { v: showText ? $t('Ocultar') : $t('Ver') }) }}</button>
          <pre v-if="showText" class="raw">{{ text }}</pre>
        </template>
        <textarea v-else v-model="text" rows="14" spellcheck="false" :placeholder="mode === 'paste' ? $t('Pega aquí el texto del objeto (Ctrl+C en el juego)…') : ''" />
        <div v-if="testing" class="muted small">{{ $t('Probando en la build…') }}</div>
        <p v-if="localErr" class="error small">{{ localErr }}</p>
        <div v-if="changes" class="chg">
          <div class="muted small">{{ $t('Si lo equipas en lugar de lo que tienes:') }}</div>
          <ChangeList :changes="changes" :limit="14" />
        </div>
        <div class="acts">
          <button class="btn primary" :disabled="!text.trim() || editBusy || !!localErr" @click="equip">{{ $t('Equipar') }}</button>
          <button class="btn ghost" @click="mode = 'view'">{{ $t('Cancelar') }}</button>
        </div>
      </template>
      <p v-if="editError" class="error small">{{ editError }}</p>
    </div>
  </div>
</template>

<style scoped>
.ie { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 20px; align-items: start; }
.left { display: flex; flex-direction: column; gap: 12px; align-items: center; }
.jewels { width: 100%; display: flex; flex-direction: column; gap: 3px; }
.jt { font-family: 'Fontin SmallCaps', var(--font); color: var(--gold); font-size: 14px; margin-bottom: 2px; }
.jw { display: flex; align-items: center; gap: 7px; text-align: left; background: var(--bg-2); border: 1px solid var(--line); color: var(--text); font: inherit; font-size: 13px; padding: 4px 9px; border-radius: 7px; cursor: pointer; font-family: 'Fontin', var(--font); }
.jw:hover { border-color: var(--line-2); }
.jw.sel { border-color: var(--gold); }
.jw.empty { color: var(--muted); border-style: dashed; }
.jw .dot { width: 8px; height: 8px; border-radius: 50%; background: #b26ad8; flex: none; }
.jw.empty .dot { background: var(--dim); }
.right { display: flex; flex-direction: column; gap: 10px; min-width: 0; max-width: 760px; }
.rh { display: flex; align-items: center; }
.rh h3 { margin: 0; }
.acts { display: flex; gap: 8px; flex-wrap: wrap; }
.btn svg { width: 15px; height: 15px; }
textarea { width: 100%; resize: vertical; font-family: ui-monospace, Consolas, monospace; font-size: 12.5px; }
.chg { padding: 8px 10px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); }
.link { background: transparent; border: 0; color: var(--gold); cursor: pointer; padding: 0; align-self: flex-start; font: inherit; font-size: 12px; text-decoration: underline; }
.raw { margin: 0; padding: 8px 10px; border-radius: 8px; background: rgba(0, 0, 0, 0.25); font-size: 12px; white-space: pre-wrap; }
.help { margin: 0; font-family: 'Fontin', var(--font); }
@media (max-width: 900px) { .ie { grid-template-columns: 1fr; } }
</style>
