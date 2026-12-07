<script setup lang="ts">
// Path of Building: importar la build de la guía y la de tu personaje, compararlas y
// probar objetos copiados del juego. Los cálculos los hace el motor oficial de PoB-PoE2.
import { computed, onMounted, ref, watch } from 'vue'
import { Download, RefreshCw } from 'lucide-vue-next'
import { api, state } from '../store'
import { prettyKey } from '../modules'
import { engine, initEngine, pob, type PobTab } from '../pob/state'
import BuildCard from '../components/pob/BuildCard.vue'
import CompareBuilds from '../components/pob/CompareBuilds.vue'
import ItemCompare from '../components/pob/ItemCompare.vue'
import Recommend from '../components/pob/Recommend.vue'
import BuildView from '../components/pob/BuildView.vue'
import BuildPlans from '../components/pob/BuildPlans.vue'
import { tr } from '../../../shared/i18n'

const props = defineProps<{ payload?: { tab?: PobTab; itemText?: string; error?: string }; openCount: number }>()

onMounted(initEngine)
watch(
  () => props.openCount,
  () => {
    if (props.payload?.tab) pob.tab = props.payload.tab
  },
  { immediate: true },
)

const TABS: { id: PobTab; label: string }[] = [
  { id: 'view', label: 'Build' },
  { id: 'builds', label: tr('Importar') },
  { id: 'plans', label: tr('Progresión') },
  { id: 'compare', label: tr('Guía vs tú') },
  { id: 'reco', label: tr('Qué comprar') },
  { id: 'item', label: tr('Probar objeto') },
]

const installing = ref(false)
async function install(force = false) {
  installing.value = true
  try {
    engine.value = await api.pob.install(force)
  } finally {
    installing.value = false
  }
}
const pct = computed(() => Math.round((engine.value?.progress ?? 0) * 100))
</script>

<template>
  <div class="pobp">
    <div class="head">
      <h2>{{ $t('Path of Building') }}</h2>
      <div class="tabs">
        <button v-for="t in TABS" :key="t.id" :class="{ on: pob.tab === t.id }" @click="pob.tab = t.id">{{ t.label }}</button>
      </div>
    </div>

    <!-- Motor -->
    <div v-if="engine && !engine.root" class="card engine">
      <template v-if="engine.busy">
        <b>{{ $t('Descargando el motor de Path of Building… {pct}%', { pct }) }}</b>
        <div class="bar"><div :style="{ width: pct + '%' }" /></div>
      </template>
      <template v-else>
        <p>
          {{ $t('Para calcular daño, EHP, resistencias… se usa el motor oficial de') }}
          <a href="#" @click.prevent="api.openExternal('https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2')">{{ $t('Path of Building PoE2') }}</a>
          {{ $t('(código abierto). Se descarga una vez desde su GitHub (unos 48 MB, sin imágenes) y se actualiza solo.') }}
        </p>
        <button class="btn primary" :disabled="installing" @click="install()"><Download />{{ $t('Descargar motor') }}</button>
      </template>
      <p v-if="engine.error" class="error small">{{ engine.error }}</p>
    </div>

    <BuildView v-if="pob.tab === 'view'" />
    <BuildsTab v-else-if="pob.tab === 'builds'" />
    <BuildPlans v-else-if="pob.tab === 'plans'" />
    <CompareBuilds v-else-if="pob.tab === 'compare'" />
    <Recommend v-else-if="pob.tab === 'reco'" />
    <ItemCompare v-else :item-text="payload?.itemText" :error="payload?.error" :open-count="openCount" />

    <p class="muted small foot">
      <template v-if="engine?.root">
        {{ $t('Motor PoB-PoE2') }} {{ engine.version }}
        <template v-if="engine.busy"> {{ $t('· actualizando {pct}%', { pct }) }}</template>
        <a v-else href="#" :title="$t('Buscar una versión nueva de PoB')" @click.prevent="install(true)"><RefreshCw class="inline" /> {{ $t('buscar actualización') }}</a>
        ·
      </template>
      {{ $t('Atajos:') }} {{ prettyKey(state.settings?.hotkeys.pob) }} {{ $t('abre este panel,') }}
      {{ prettyKey(state.settings?.hotkeys.pobCompare) }} {{ $t('prueba el objeto bajo el cursor. Cálculos de') }} <a href="#" @click.prevent="api.openExternal('https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2')">{{ $t('Path of Building Community') }}</a> {{ $t('(MIT).') }}
    </p>
  </div>
</template>

<script lang="ts">
// Pestaña "Builds": las dos tarjetas de importación.
import { defineComponent, h } from 'vue'
const BuildsTab = defineComponent({
  setup() {
    return () =>
      h('div', { class: 'builds' }, [
        h(BuildCard, {
          which: 'guide', title: tr('Build de la guía'),
          hint: tr('Pega el código de PoB o el enlace de la guía que sigues (pobb.in, maxroll, poe.ninja…).'),
        }),
        h(BuildCard, {
          which: 'current', title: tr('Tu personaje'),
          hint: tr('Exporta tu personaje en Path of Building o poe.ninja y pega aquí el código o el enlace.'),
        }),
      ])
  },
})
</script>

<style scoped>
.head { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; margin-bottom: 12px; }
.head h2 { margin: 0; }
.tabs { display: flex; gap: 3px; padding: 3px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); }
.tabs button { background: transparent; border: 0; color: var(--muted); font: inherit; padding: 5px 12px; border-radius: 7px; cursor: pointer; }
.tabs button:hover { color: var(--text); }
.tabs button.on { background: var(--bg-4); color: var(--gold-2); box-shadow: inset 0 0 0 1px rgba(201, 162, 75, 0.35); }
.engine { margin-bottom: 12px; }
.engine p { margin: 0 0 10px; }
.bar { height: 8px; border-radius: 4px; background: var(--bg-2); overflow: hidden; margin-top: 8px; }
.bar div { height: 100%; background: var(--gold-grad); transition: width 0.2s; }
:deep(.builds) { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 12px; }
.foot { margin-top: 16px; }
.foot a { color: var(--gold); }
.inline { width: 12px; height: 12px; vertical-align: -1px; }
.btn svg { width: 15px; height: 15px; }
</style>
