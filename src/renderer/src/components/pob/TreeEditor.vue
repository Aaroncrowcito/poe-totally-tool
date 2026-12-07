<script setup lang="ts">
// Árbol de pasivas editable: al pasar el ratón por un nodo se ve el camino y cuánto cambia la
// build (calculado por PoB); clic asigna o quita; clic derecho cambia el atributo de los nodos
// de atributo. Con buscador de nodos.
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { RotateCcw, Search } from 'lucide-vue-next'
import { api } from '../../store'
import { pob, treeOf, type BuildSlot } from '../../pob/state'
import { applyEdit, editBusy } from '../../pob/edit'
import type { PobNodePreview, PobSummary, PobTreeGeometry } from '../../../../shared/pob'
import PassiveTreeView, { type TreeViewState } from './PassiveTreeView.vue'
import { tr } from '../../../../shared/i18n'

const props = defineProps<{ slot: BuildSlot; summary: PobSummary }>()

/** Dónde se asignan los nodos nuevos: normal o solo en un set de armas (como en PoB). */
const mode = ref<0 | 1 | 2>(0)

const geom = ref<PobTreeGeometry | null>(null)
const error = ref('')
const view = reactive<TreeViewState>({ x: 0, y: 0, s: 0 })
const tv = ref<InstanceType<typeof PassiveTreeView>>()

watch(
  () => [props.summary.tree.version, pob[props.slot]?.xml] as const,
  async ([version]) => {
    const b = pob[props.slot]
    if (!b) return
    try {
      geom.value = await treeOf(b, version)
    } catch (e) {
      error.value = String(e instanceof Error ? e.message : e)
    }
  },
  { immediate: true },
)

// ---------- vista previa del nodo bajo el ratón ----------
const preview = ref<(PobNodePreview & { id: number }) | null>(null)
let hoverId: number | null = null
let timer: ReturnType<typeof setTimeout> | null = null
const cache = new Map<string, PobNodePreview>()
function onHover(id: number | null) {
  hoverId = id
  if (timer) clearTimeout(timer)
  if (id == null) return (preview.value = null)
  if (preview.value && preview.value.id !== id) preview.value = null
  const b = pob[props.slot]
  if (!b) return
  const key = b.xml.length + ':' + id + ':' + props.summary.tree.alloc.length + ':' + mode.value
  const hit = cache.get(key)
  if (hit) return (preview.value = { ...hit, id })
  timer = setTimeout(async () => {
    try {
      const r = await api.pob.nodePreview(b.xml, id, mode.value)
      const path = arr<number>(r.path)
      const res = { ...r, path, node: arr(r.node), total: r.total ? arr(r.total) : undefined }
      cache.set(key, res)
      if (cache.size > 400) cache.clear()
      if (hoverId === id && pob[props.slot]?.xml === b.xml) preview.value = { ...res, id }
    } catch {
      /* nodo raro (inicio de clase…): sin vista previa */
    }
  }, 90)
}
const arr = <T,>(x: T[] | Record<string, T> | undefined): T[] => (Array.isArray(x) ? x : Object.values(x ?? {}))
watch([() => pob[props.slot]?.xml, mode], () => {
  cache.clear()
  preview.value = null
  if (hoverId != null) onHover(hoverId)
})

async function onClick(id: number) {
  const pv = preview.value?.id === id ? preview.value : null
  const node = geom.value?.nodes.find((n) => n.id === id)
  if (!node || node.t === 'ClassStart' || node.t === 'AscendClassStart') return
  const allocated = props.summary.tree.alloc.includes(id)
  if (!allocated && pv && !pv.reachable) return
  await applyEdit(props.slot, [allocated ? { op: 'dealloc', id } : { op: 'alloc', id, mode: mode.value }])
}

const ATTR_ORDER = ['Strength', 'Dexterity', 'Intelligence']
async function onContext(id: number) {
  const node = geom.value?.nodes.find((n) => n.id === id)
  if (!node?.attr || !props.summary.tree.alloc.includes(id)) return
  const cur = props.summary.tree.overrides[String(id)]?.name ?? ''
  const i = ATTR_ORDER.findIndex((a) => cur.includes(a))
  await applyEdit(props.slot, [{ op: 'attribute', id, index: (((i + 1) % 3) + 1) as 1 | 2 | 3 }])
}

async function resetTree() {
  if (!confirm(tr('¿Quitar todos los nodos del árbol (también los de ascendencia)?'))) return
  await applyEdit(props.slot, [{ op: 'resetTree' }])
}

// ---------- búsqueda ----------
const query = ref('')
// Filtros: resaltan tipos de nodo (y, con «Solo asignados», solo los que tienes).
type Filter = 'Keystone' | 'Notable' | 'asc' | 'Socket'
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'Keystone', label: tr('Piedras angulares') }, { id: 'Notable', label: tr('Notables') }, { id: 'asc', label: tr('Ascendencia') }, { id: 'Socket', label: tr('Engarces') },
]
const filters = ref<Set<Filter>>(new Set())
const onlyAlloc = ref(false)
function toggleFilter(f: Filter) {
  const s = new Set(filters.value)
  if (s.has(f)) s.delete(f)
  else s.add(f)
  filters.value = s
}
const matches = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!geom.value || (q.length < 2 && !filters.value.size && !onlyAlloc.value)) return []
  const asc = props.summary.ascendancy
  const alloc = new Set(props.summary.tree.alloc)
  return geom.value.nodes
    .filter((n) => (!n.a || n.a === asc) && n.t !== 'ClassStart' && n.t !== 'AscendClassStart')
    .filter((n) => q.length < 2 || n.n?.toLowerCase().includes(q) || n.s?.some((s) => s.toLowerCase().includes(q)))
    .filter((n) => !filters.value.size || [...filters.value].some((f) => (f === 'asc' ? !!n.a : n.t === f)))
    .filter((n) => !onlyAlloc.value || alloc.has(n.id))
    .map((n) => n.id)
})
const showCount = computed(() => query.value.trim().length >= 2 || filters.value.size > 0 || onlyAlloc.value)
let cursor = 0
function nextMatch() {
  if (!matches.value.length) return
  cursor = (cursor + 1) % matches.value.length
  tv.value?.centerOn(matches.value[cursor])
}
watch(matches, () => (cursor = -1))

const jewels = computed(() => {
  const out: Record<string, string> = {}
  for (const [id, it] of Object.entries(props.summary.jewels ?? {})) out[id] = it.title || it.name
  return out
})
const focus = computed(() => props.summary.tree.alloc)

// El árbol ocupa casi todo el alto de la ventana (mínimo 520 px).
const winH = ref(window.innerHeight)
const onResize = () => (winH.value = window.innerHeight)
onMounted(() => window.addEventListener('resize', onResize))
onBeforeUnmount(() => window.removeEventListener('resize', onResize))
const treeHeight = computed(() => Math.max(520, winH.value - 230))
const pts = computed(() => props.summary.points)
</script>

<template>
  <div class="te">
    <div class="bar">
      <div class="search">
        <Search />
        <input v-model="query" :placeholder="$t('Buscar nodo (nombre o stat)…')" @keydown.enter="nextMatch" />
        <span v-if="showCount" class="muted small">{{ matches.length }} {{ matches.length === 1 ? $t('nodo') : $t('nodos') }}</span>
      </div>
      <div class="chips" :title="$t('Resalta tipos de nodo; Intro en el buscador va de uno en uno')">
        <button v-for="f in FILTERS" :key="f.id" :class="['chip-f', { on: filters.has(f.id) }]" @click="toggleFilter(f.id)">{{ f.label }}</button>
        <button :class="['chip-f', { on: onlyAlloc }]" @click="onlyAlloc = !onlyAlloc">{{ $t('Solo asignados') }}</button>
      </div>
      <span v-if="pts" :class="['pts', { bad: pts.used > pts.available }]" :title="$t('Puntos de pasiva usados / disponibles a este nivel')">
        {{ $t('{used} / {available} puntos · asc. {asc}/{ascMax}', { used: pts.used, available: pts.available, asc: pts.asc, ascMax: pts.ascMax }) }}
      </span>
      <div class="seg" :title="$t('Dónde se asignan los nodos nuevos')">
        <button :class="{ on: mode === 0 }" @click="mode = 0">{{ $t('Normal') }}</button>
        <button :class="{ on: mode === 1 }" class="w1" @click="mode = 1">{{ $t('Set de armas 1') }}</button>
        <button :class="{ on: mode === 2 }" class="w2" @click="mode = 2">{{ $t('Set de armas 2') }}</button>
      </div>
      <span class="grow" />
      <span v-if="editBusy" class="muted small">{{ $t('Calculando…') }}</span>
      <button class="btn sm ghost" :title="$t('Quitar todos los nodos')" @click="resetTree"><RotateCcw />{{ $t('Reiniciar') }}</button>
    </div>
    <p v-if="error" class="error small">{{ error }}</p>
    <PassiveTreeView
      v-if="geom"
      ref="tv"
      :geom="geom"
      :ascendancy="summary.ascendancy"
      :alloc="summary.tree.alloc"
      :overrides="[summary.tree.overrides]"
      :view="view"
      :focus="focus"
      :height="treeHeight"
      editable
      :preview="preview"
      :highlight="matches"
      :jewels="jewels"
      :ws="summary.tree.ws"
      @hover-node="onHover"
      @node-click="onClick"
      @node-context="onContext"
    />
    <p v-else class="muted small">{{ $t('Cargando el árbol…') }}</p>
    <p class="muted small help">
      {{ $t('Pasa el ratón por un nodo para ver lo que te da (verde: asignar el camino, rojo: quitarlo). Clic para asignar o quitar; clic derecho en un nodo de atributo para cambiar entre Fuerza, Destreza e Inteligencia.') }}
    </p>
  </div>
</template>

<style scoped>
.te { display: flex; flex-direction: column; gap: 8px; }
.bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.chips { display: flex; gap: 4px; flex-wrap: wrap; }
.chip-f { background: var(--bg-2); border: 1px solid var(--line); color: var(--muted); font: inherit; font-size: 12px; padding: 3px 9px; border-radius: 999px; cursor: pointer; }
.chip-f:hover { color: var(--text); }
.chip-f.on { color: #7fe0e8; border-color: rgba(127, 224, 232, 0.55); background: rgba(127, 224, 232, 0.07); }
.search { display: flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--line); }
.search svg { width: 14px; height: 14px; color: var(--muted); }
.search input { background: transparent; border: 0; outline: none; color: var(--text); font: inherit; width: 240px; padding: 2px 0; }
.pts { font-size: 13px; padding: 3px 10px; border-radius: 999px; background: var(--bg-2); border: 1px solid var(--line); color: var(--gold-2); }
.pts.bad { color: var(--bad); border-color: rgba(224, 108, 95, 0.4); }
.btn svg { width: 14px; height: 14px; }
.seg { display: flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--line); }
.seg button { background: transparent; border: 0; color: var(--muted); font: inherit; font-size: 12.5px; padding: 3px 9px; border-radius: 6px; cursor: pointer; }
.seg button.on { background: var(--bg-4); color: var(--gold-2); }
.seg button.w1.on { color: #f08a7e; }
.seg button.w2.on { color: #8fd18a; }
.help { margin: 0; font-family: 'Fontin', var(--font); }
</style>
