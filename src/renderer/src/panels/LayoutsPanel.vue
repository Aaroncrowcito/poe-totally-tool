<script setup lang="ts">
// Layouts de zonas (Act-Decoder de Exile UI). Cada zona tiene varias variantes;
// algunas se dividen en sub-variantes según las pistas del minimapa.
import { computed, ref, watch } from 'vue'
import { tr } from '../../../shared/i18n'
defineProps<{ embedded?: boolean }>()
import { layoutsFor, ASSETS, type LayoutNode } from '../../../shared/guideData'
import { actLabel, actOf } from '../../../shared/guide'
import { AREA_INDEX, asset, lv } from '../guideView'

const zonesWithLayouts = computed(() => {
  const ids = new Set(ASSETS.layouts.filter((f) => f.includes(' ')).map((f) => f.slice(0, f.indexOf(' ')).toLowerCase()))
  return [...ids]
    .map((id) => ({ id, name: AREA_INDEX.get(id)?.name ?? id, act: actOf(id) }))
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
})

const zone = ref<string>('')
watch(
  () => lv.value.areaId,
  (id) => {
    if (id && zonesWithLayouts.value.some((z) => z.id === id)) zone.value = id
    else if (!zone.value) zone.value = zonesWithLayouts.value[0]?.id ?? ''
    path.value = []
    big.value = null
  },
  { immediate: true },
)

const tree = computed(() => layoutsFor(zone.value))
const path = ref<LayoutNode[]>([])
const big = ref<LayoutNode | null>(null)
const showLegend = ref(false)
const current = computed(() => (path.value.length ? path.value[path.value.length - 1].children : tree.value))

function pick(n: LayoutNode) {
  // Una variante con una sola opción final se abre directamente.
  if (n.children.length === 1 && !n.children[0].children.length) {
    path.value = [...path.value, n]
    big.value = n.children[0]
  } else if (n.children.length) path.value = [...path.value, n]
  else big.value = n
}
const label = (n: LayoutNode) => (/^x/i.test(n.key) ? tr('Leyenda de la zona') : `Variante ${n.key.split('_').pop()}`)
function back() {
  if (big.value) big.value = null
  else path.value = path.value.slice(0, -1)
}
</script>

<template>
  <div>
    <h2 v-if="!embedded">{{ $t('Layouts de zonas') }}</h2>
    <div class="row">
      <select v-model="zone" class="grow" @change="path = []; big = null">
        <option v-for="z in zonesWithLayouts" :key="z.id" :value="z.id">
          {{ actLabel(z.act) }} · {{ z.name }}{{ z.id === lv.areaId ? $t(' (aquí)') : '' }}
        </option>
      </select>
      <button class="btn sm" @click="showLegend = !showLegend">{{ $t('Leyenda') }}</button>
    </div>
    <img v-if="showLegend" class="legend" :src="asset('layouts/explanation.jpg')" :alt="$t('Leyenda')" />

    <p class="muted small">
      {{ $t('Compara con tu minimapa:') }} <b>{{ $t('bordes blancos') }}</b> {{ $t('= layout identificado;') }} <b>{{ $t('naranja') }}</b> {{ $t('= ejemplo no concluyente. Si una variante tiene más opciones, al hacer clic se muestran.') }}
    </p>

    <div v-if="path.length || big" class="row crumbs">
      <button class="btn sm" @click="back">{{ $t('‹ Atrás') }}</button>
      <span class="muted small">{{ $t('Variante {v}', { v: (big ?? path[path.length - 1]).key.replace(/_/g, ' › ') }) }}</span>
    </div>

    <div v-if="big" class="big">
      <img :src="asset(`layouts/${big.file}`)" :class="{ sample: big.sample }" />
    </div>
    <div v-else class="grid">
      <button v-for="n in current" :key="n.key" :class="['cell', { sample: n.sample }]" @click="pick(n)">
        <img :src="asset(`layouts/${n.file}`)" loading="lazy" />
        <span class="tag">{{ label(n) }}<template v-if="n.children.length > 1"> {{ $t('· {length} opciones ›', { length: n.children.length }) }}</template></span>
      </button>
    </div>
    <p v-if="!current.length && !big" class="muted">{{ $t('Esta zona no tiene layouts.') }}</p>
  </div>
</template>

<style scoped>
.legend { width: 100%; margin: 8px 0; border-radius: 6px; border: 1px solid var(--line); }
.crumbs { margin: 8px 0; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 8px; margin-top: 8px; }
.cell {
  position: relative; padding: 0; border: 2px solid #e8e8e8; border-radius: 6px; background: #000;
  cursor: pointer; overflow: hidden; aspect-ratio: 1;
}
.cell.sample { border-color: #ff8111; }
.cell:hover { border-color: var(--gold-2); }
.cell img { width: 100%; height: 100%; object-fit: contain; display: block; }
.tag { position: absolute; left: 4px; bottom: 4px; background: rgba(0, 0, 0, 0.75); color: #fff; font-size: 11px; padding: 1px 6px; border-radius: 3px; }
.big img { width: 100%; border: 2px solid #e8e8e8; border-radius: 6px; background: #000; }
.big img.sample { border-color: #ff8111; }
</style>
