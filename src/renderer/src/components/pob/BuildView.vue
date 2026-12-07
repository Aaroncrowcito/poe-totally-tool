<script setup lang="ts">
// Pestaña "Build": la build entera de un vistazo y editable. A la izquierda las stats, arriba
// el diagnóstico con lo que falla y, debajo, árbol, gemas, objetos y configuración. Cada cambio
// lo calcula el motor de PoB; se puede deshacer y rehacer.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Copy, FilePlus2, Redo2, Share2, Undo2 } from 'lucide-vue-next'
import { api } from '../../store'
import { engine, pob, summaryOf, type BuildSlot, type ViewTab } from '../../pob/state'
import { applyEdit, canRedo, canUndo, editBusy, editError, newBuild, redo, undo } from '../../pob/edit'
import { classArt } from '../../pob/itemArt'
import { diagnose, type DiagAction } from '../../../../shared/buildDiagnostics'
import type { PobClassInfo, PobSummary } from '../../../../shared/pob'
import StatSidebar from './StatSidebar.vue'
import DiagnosticsList from './DiagnosticsList.vue'
import TreeEditor from './TreeEditor.vue'
import GemsEditor from './GemsEditor.vue'
import ItemsEditor from './ItemsEditor.vue'
import ConfigEditor from './ConfigEditor.vue'
import CalcsView from './CalcsView.vue'
import NotesEditor from './NotesEditor.vue'
import BuildShare from './BuildShare.vue'
import BuildCard from './BuildCard.vue'
import { tr } from '../../../../shared/i18n'

const slot = computed<BuildSlot>(() => pob.viewSlot)
const build = computed(() => pob[slot.value])
const summary = ref<PobSummary | null>(null)
const error = ref('')

watch(
  () => [build.value?.xml, engine.value?.root] as const,
  async ([xml, root]) => {
    error.value = ''
    if (!xml || !root) return (summary.value = null)
    try {
      const s = await summaryOf(build.value!)
      if (build.value?.xml === xml) summary.value = s
    } catch (e) {
      error.value = String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    }
  },
  { immediate: true },
)

const diags = computed(() => (summary.value ? diagnose(summary.value) : []))
function onAction(a: DiagAction) {
  if (a.kind === 'reco') {
    pob.kpi = a.kpi
    pob.tab = 'reco'
  } else pob.viewTab = a.tab
}

// ---------- clase, ascendencia y nivel ----------
const classes = ref<PobClassInfo[]>([])
onMounted(async () => {
  try {
    classes.value = await api.pob.classes()
  } catch {
    /* motor sin arrancar: se reintenta al crear build */
  }
})
const ascList = computed(() => classes.value.find((c) => c.name === summary.value?.className)?.ascendancies ?? [])
async function setAsc(e: Event) {
  const name = (e.target as HTMLSelectElement).value
  if (name) await applyEdit(slot.value, [{ op: 'ascendancy', name }])
}
async function setLevel(e: Event) {
  const v = Math.round(Number((e.target as HTMLInputElement).value))
  if (Number.isFinite(v) && v >= 1 && v <= 100 && v !== summary.value?.level) await applyEdit(slot.value, [{ op: 'level', value: v }])
}

// ---------- habilidad principal y set de armas ----------
const skillGroups = computed(() =>
  (summary.value?.skills ?? [])
    .map((g, i) => {
      const gems = Array.isArray(g.gems) ? g.gems : (Object.values(g.gems ?? {}) as typeof g.gems)
      const active = gems.find((x) => !x.support && x.enabled)
      return { index: i + 1, label: g.label || active?.name || tr('Grupo {n}', { n: i + 1 }), ok: !!active && g.enabled }
    })
    .filter((g) => g.ok),
)
const mainGroup = computed(() => summary.value?.mainGroup ?? 0)
async function setMain(e: Event) {
  const g = Number((e.target as HTMLSelectElement).value)
  if (g && g !== mainGroup.value) await applyEdit(slot.value, [{ op: 'mainGroup', group: g }])
}
async function setWeaponSet(n: 1 | 2) {
  if (summary.value?.weaponSet?.active !== n) await applyEdit(slot.value, [{ op: 'weaponSet', set: n }])
}

// ---------- build nueva ----------
const creating = ref(false)
const newClass = ref('')
const newAsc = ref('')
const newLevel = ref(1)
const newAscList = computed(() => classes.value.find((c) => c.name === newClass.value)?.ascendancies ?? [])
async function openNew() {
  creating.value = true
  if (!classes.value.length) classes.value = await api.pob.classes().catch(() => [])
  newClass.value ||= classes.value[0]?.name ?? ''
}
async function create() {
  if (pob[slot.value] && !confirm(tr('Se sustituirá la build actual de este hueco (puedes deshacerlo). ¿Seguir?'))) return
  await newBuild(slot.value, newClass.value, newAsc.value || undefined, newLevel.value)
  creating.value = false
}

const sharing = ref(false)

// ---------- copiar código ----------
const copied = ref(false)
async function copyCode() {
  if (!build.value) return
  await navigator.clipboard.writeText(await api.pob.encode(build.value.xml))
  copied.value = true
  setTimeout(() => (copied.value = false), 1200)
}

// ---------- atajos de deshacer ----------
function onKey(e: KeyboardEvent) {
  const t = e.target as HTMLElement
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
  if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    undo(slot.value)
  } else if (e.ctrlKey && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
    e.preventDefault()
    redo(slot.value)
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const TABS: { id: ViewTab; label: string }[] = [
  { id: 'tree', label: tr('Árbol') },
  { id: 'gems', label: tr('Gemas') },
  { id: 'items', label: tr('Objetos') },
  { id: 'calcs', label: tr('Cálculos') },
  { id: 'config', label: tr('Configuración') },
  { id: 'notes', label: tr('Notas') },
]
const who = computed(() => {
  const s = summary.value
  if (!s) return build.value?.label ?? ''
  return s.ascendancy && s.ascendancy !== 'None' ? s.ascendancy : s.className
})
</script>

<template>
  <div class="bv">
    <div class="top">
      <div class="seg">
        <button :class="{ on: slot === 'current' }" @click="pob.viewSlot = 'current'">{{ $t('Tu personaje') }}</button>
        <button :class="{ on: slot === 'guide' }" @click="pob.viewSlot = 'guide'">{{ $t('Guía') }}</button>
      </div>

      <template v-if="build && summary">
        <img v-if="classArt(summary.className, summary.ascendancy)" :src="classArt(summary.className, summary.ascendancy)!" class="portrait" alt="" />
        <div class="who">
          <b>{{ $gn(who) }}</b>
          <span v-if="who !== summary.className" class="muted small">{{ $gn(summary.className) }}</span>
        </div>
        <label class="fld">{{ $t('Nivel') }} <input type="number" min="1" max="100" :value="summary.level" @change="setLevel" /></label>
        <label v-if="ascList.length" class="fld">
          {{ $t('Ascendencia') }}
          <select :value="summary.ascendancy && summary.ascendancy !== 'None' ? summary.ascendancy : ''" @change="setAsc">
            <option v-if="!summary.ascendancy || summary.ascendancy === 'None'" value="">{{ $t('Ninguna') }}</option>
            <option v-for="a in ascList" :key="a" :value="a">{{ $gn(a) }}</option>
          </select>
        </label>
        <label v-if="skillGroups.length" class="fld">
          {{ $t('Habilidad principal') }}
          <select :value="mainGroup" class="msk" @change="setMain">
            <option v-for="g in skillGroups" :key="g.index" :value="g.index">{{ g.label.split(', ').map($gn).join(', ') }}</option>
          </select>
        </label>
        <div v-if="summary.weaponSet?.has2" class="seg ws" :title="$t('Set de armas activo')">
          <button :class="{ on: summary.weaponSet.active === 1 }" @click="setWeaponSet(1)">I</button>
          <button :class="{ on: summary.weaponSet.active === 2 }" @click="setWeaponSet(2)">{{ $t('II') }}</button>
        </div>
      </template>

      <span class="grow" />
      <template v-if="build">
        <button class="btn sm ghost" :disabled="!canUndo(slot)" :title="$t('Deshacer (Ctrl+Z)')" @click="undo(slot)"><Undo2 /></button>
        <button class="btn sm ghost" :disabled="!canRedo(slot)" :title="$t('Rehacer (Ctrl+Y)')" @click="redo(slot)"><Redo2 /></button>
        <button v-if="summary" class="btn sm ghost" :title="$t('Imagen, Markdown o código para compartir')" @click="sharing = true"><Share2 />{{ $t('Compartir') }}</button>
        <button class="btn sm ghost" :title="$t('Copiar el código de PoB')" @click="copyCode"><Copy />{{ copied ? $t('¡Copiado!') : $t('Código') }}</button>
      </template>
      <button class="btn sm ghost" :title="$t('Empezar una build desde cero')" @click="openNew"><FilePlus2 />{{ $t('Nueva') }}</button>
    </div>

    <div v-if="creating" class="card newb">
      <b>{{ $t('Build nueva') }}</b>
      <label class="fld">{{ $t('Clase') }}
        <select v-model="newClass" @change="newAsc = ''"><option v-for="c in classes" :key="c.name" :value="c.name">{{ $gn(c.name) }}</option></select>
      </label>
      <label class="fld">{{ $t('Ascendencia') }}
        <select v-model="newAsc"><option value="">{{ $t('Ninguna') }}</option><option v-for="a in newAscList" :key="a" :value="a">{{ a }}</option></select>
      </label>
      <label class="fld">{{ $t('Nivel') }} <input v-model.number="newLevel" type="number" min="1" max="100" /></label>
      <span class="grow" />
      <button class="btn primary" :disabled="!newClass || editBusy" @click="create">{{ $t('Crear') }}</button>
      <button class="btn ghost" @click="creating = false">{{ $t('Cancelar') }}</button>
    </div>

    <p v-if="error" class="error small">{{ error }}</p>
    <p v-if="editError" class="error small">{{ editError }}</p>

    <div v-if="!build" class="empty">
      <BuildCard
        :which="slot"
        :title="slot === 'current' ? $t('Importa tu personaje') : $t('Importa la guía')"
        :hint="slot === 'current' ? $t('Exporta tu personaje en Path of Building o poe.ninja y pega aquí el código o el enlace. También puedes empezar una build nueva.') : $t('Pega el código de PoB o el enlace de la guía que sigues (pobb.in, maxroll, poe.ninja…).')"
      />
    </div>

    <div v-else-if="summary" class="grid">
      <StatSidebar :summary="summary" />
      <div class="main">
        <DiagnosticsList :list="diags" :can-reco="slot === 'current'" @action="onAction" />
        <div class="tabs">
          <button v-for="t in TABS" :key="t.id" :class="{ on: pob.viewTab === t.id }" @click="pob.viewTab = t.id">{{ t.label }}</button>
        </div>
        <TreeEditor v-if="pob.viewTab === 'tree'" :slot="slot" :summary="summary" />
        <GemsEditor v-else-if="pob.viewTab === 'gems'" :slot="slot" :summary="summary" />
        <ItemsEditor v-else-if="pob.viewTab === 'items'" :slot="slot" :summary="summary" @reco="pob.tab = 'reco'" />
        <CalcsView v-else-if="pob.viewTab === 'calcs'" :slot="slot" :summary="summary" />
        <NotesEditor v-else-if="pob.viewTab === 'notes'" :key="slot" :slot="slot" :summary="summary" />
        <ConfigEditor v-else :slot="slot" :summary="summary" />
      </div>
    </div>
    <p v-else-if="engine?.root && !error" class="muted">{{ $t('Calculando la build…') }}</p>
    <BuildShare v-if="sharing && summary" :slot="slot" :summary="summary" @close="sharing = false" />
  </div>
</template>

<style scoped>
.bv { display: flex; flex-direction: column; gap: 12px; }
.top { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.seg { display: flex; gap: 3px; padding: 3px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); }
.seg button { background: transparent; border: 0; color: var(--muted); font: inherit; padding: 4px 12px; border-radius: 7px; cursor: pointer; }
.seg button.on { background: var(--bg-4); color: var(--gold-2); box-shadow: inset 0 0 0 1px rgba(201, 162, 75, 0.35); }
.portrait { width: 44px; height: 44px; border-radius: 50%; object-fit: cover; border: 2px solid rgba(201, 162, 75, 0.55); }
.who { display: flex; flex-direction: column; line-height: 1.2; }
.who b { font-family: var(--display); color: var(--gold-2); font-size: 16px; }
.fld { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 13px; }
.fld input { width: 64px; }
.msk { max-width: 230px; }
.ws button { padding: 4px 10px; font-weight: 700; }
.btn svg { width: 15px; height: 15px; }
.newb { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.empty { max-width: 640px; }
.grid { display: grid; grid-template-columns: 270px minmax(0, 1fr); gap: 14px; align-items: start; }
.grid > :first-child { position: sticky; top: 0; max-height: calc(100vh - 150px); overflow-y: auto; padding-right: 2px; }
.main { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.tabs { display: flex; gap: 3px; padding: 3px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); align-self: flex-start; }
.tabs button { background: transparent; border: 0; color: var(--muted); font: inherit; padding: 5px 14px; border-radius: 7px; cursor: pointer; }
.tabs button:hover { color: var(--text); }
.tabs button.on { background: var(--bg-4); color: var(--gold-2); box-shadow: inset 0 0 0 1px rgba(201, 162, 75, 0.35); }
@media (min-width: 1500px) { .grid { grid-template-columns: 300px minmax(0, 1fr); } }
@media (max-width: 1000px) { .grid { grid-template-columns: 1fr; } .grid > :first-child { position: static; } }
</style>
