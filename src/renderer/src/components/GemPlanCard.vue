<script setup lang="ts">
// Plan de gemas del leveo: a partir de la build importada en Builds, qué gema tallar con cada Uncut Gem
// (habilidad, soporte, espíritu), en el orden de la build. La próxima de cada tipo sale en la caja del juego.
import { computed, reactive } from 'vue'
import { api } from '../store'
import { pob } from '../pob/state'
import { ATTR_COLOR, KINDS, gemBuild, gemError, gemLoading, gemPlan, gemQueues, gems, toggleTaken } from '../pob/gems'
import { KIND_LABEL, nextGem, type GemKind } from '../../../shared/gemPlan'

/** Nivel de la Uncut Gem que tienes ahora (opcional), por tipo. */
const uncut = reactive<Record<GemKind, number | null>>({ skill: null, support: null, spirit: null })
const columns = computed(() =>
  KINDS.map((kind) => {
    const list = gemQueues.value.queue.filter((g) => g.kind === kind)
    const lvl = uncut[kind]
    return { kind, list, pick: nextGem(gemQueues.value.queue, kind, gems.taken, lvl ?? undefined), lvl }
  }).filter((c) => c.list.length),
)
const sets = computed(() => gemPlan.value ?? [])
function toggleSet(id: number) {
  const i = gems.sets.indexOf(id)
  if (i >= 0) gems.sets.splice(i, 1)
  else gems.sets.push(id)
}
const done = computed(() => gemQueues.value.queue.filter((g) => gems.taken.includes(g.name)).length)
</script>

<template>
  <div class="card gp">
    <div class="row between">
      <b>{{ $t('Gemas de la build') }}</b>
      <label class="chk small"><input v-model="gems.show" type="checkbox" /> {{ $t('Mostrar la próxima en la caja del juego') }}</label>
    </div>

    <div class="row wrap src">
      <span class="muted small">{{ $t('Build:') }}</span>
      <div class="seg">
        <button :class="{ on: gems.source === 'guide' }" :disabled="!pob.guide" @click="gems.source = 'guide'">{{ $t('Guía') }}</button>
        <button :class="{ on: gems.source === 'current' }" :disabled="!pob.current" @click="gems.source = 'current'">{{ $t('Tu personaje') }}</button>
      </div>
      <span v-if="gemBuild" class="muted small">{{ gemBuild.label }}</span>
    </div>

    <p v-if="!gemBuild" class="muted small">
      {{ $t('Importa la build de la guía en') }} <a href="#" @click.prevent="api.openPanel('pob')">{{ $t('Builds') }}</a> {{ $t('y aquí verás qué gema tallar con cada Uncut Gem que te caiga.') }}
    </p>
    <p v-else-if="gemLoading" class="muted small">{{ $t('Leyendo las gemas de la build…') }}</p>
    <p v-if="gemError" class="error small">{{ gemError }}</p>

    <template v-if="gemPlan && gemBuild">
      <div v-if="sets.length > 1" class="row wrap sets">
        <span class="muted small">{{ $t('Skill sets:') }}</span>
        <button :class="['pill', { on: !gems.sets.length }]" @click="gems.sets = []">{{ $t('Todos, en orden') }}</button>
        <button v-for="s in sets" :key="s.id" :class="['pill', { on: gems.sets.includes(s.id) }]" @click="toggleSet(s.id)">{{ s.title }}</button>
      </div>
      <p class="muted small">
        {{ $t('Una gema de tier T se talla con una Uncut Gem de nivel T o más. Marca las que ya tienes; si te cae una Uncut de nivel bajo, escribe su nivel y te digo cuál tallar con ella.') }}
        <span v-if="gemQueues.queue.length">{{ $t('Llevas {done}/{length}.', { done, length: gemQueues.queue.length }) }}</span>
        <a v-if="gems.taken.length" href="#" @click.prevent="gems.taken = []">{{ $t('Empezar de cero') }}</a>
      </p>

      <div class="cols">
        <div v-for="c in columns" :key="c.kind" class="col">
          <div class="ch">
            <b>{{ KIND_LABEL[c.kind].uncut }}</b>
            <label class="muted small">{{ $t('nivel') }} <input v-model.number="uncut[c.kind]" type="number" min="1" max="20" placeholder="—" class="lv" /></label>
          </div>
          <div v-if="c.pick" class="pick">
            {{ $t('Talla') }} <b :style="{ color: ATTR_COLOR[c.pick.attr ?? ''] }">{{ $gn(c.pick.name) }}</b>
          </div>
          <div v-else-if="c.lvl" class="muted small">{{ $t('Con nivel {lvl} no hay ninguna pendiente: guárdala.', { lvl: c.lvl }) }}</div>
          <label v-for="g in c.list" :key="g.name" :class="['gem', { taken: gems.taken.includes(g.name), next: c.pick?.name === g.name }]" :title="`${g.set}${g.group ? ' · ' + g.group : ''}`">
            <input type="checkbox" :checked="gems.taken.includes(g.name)" @change="toggleTaken(g.name)" />
            <span class="t">T{{ g.tier }}</span>
            <span :style="{ color: ATTR_COLOR[g.attr ?? ''] }">{{ $gn(g.name) }}</span>
          </label>
        </div>
      </div>
      <p v-if="gemQueues.notCut.length" class="muted small">
        {{ $t('No salen de Uncut Gems (linaje, de objetos…): {v}.', { v: gemQueues.notCut.map((g) => g.name).join(', ') }) }}
      </p>
    </template>
  </div>
</template>

<style scoped>
.gp { margin-top: 12px; display: flex; flex-direction: column; gap: 6px; }
.between { justify-content: space-between; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.chk { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
.chk input, .gem input { accent-color: var(--gold); margin: 0; }
.src, .sets { gap: 8px; align-items: center; }
.seg { display: inline-flex; gap: 3px; padding: 3px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); }
.seg button { background: transparent; border: 0; color: var(--muted); font: inherit; padding: 3px 10px; border-radius: 7px; cursor: pointer; font-size: 13px; }
.seg button.on { background: var(--bg-4); color: var(--gold-2); box-shadow: inset 0 0 0 1px rgba(201, 162, 75, 0.35); }
.seg button:disabled { opacity: 0.4; cursor: default; }
.pill { cursor: pointer; font: inherit; font-size: 12.5px; }
.pill.on { color: var(--gold-2); border-color: rgba(232, 200, 115, 0.5); }
.cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
.col { display: flex; flex-direction: column; gap: 2px; background: var(--bg-2); border: 1px solid var(--line); border-radius: 8px; padding: 8px; }
.ch { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 4px; }
.ch b { color: var(--gold); font-size: 13.5px; }
.lv { width: 52px; padding: 1px 6px; font-size: 12.5px; }
.pick { padding: 4px 8px; margin-bottom: 4px; border-radius: 6px; background: rgba(111, 207, 127, 0.1); border: 1px solid rgba(111, 207, 127, 0.35); font-size: 13.5px; }
.gem { display: flex; align-items: center; gap: 7px; padding: 2px 4px; border-radius: 5px; cursor: pointer; font-size: 13.5px; }
.gem:hover { background: var(--bg-3); }
.gem.taken { opacity: 0.45; text-decoration: line-through; }
.gem.next { background: rgba(111, 207, 127, 0.08); }
.t { font-size: 11px; min-width: 26px; text-align: center; padding: 0 3px; border-radius: 4px; border: 1px solid var(--line); color: var(--gold-2); }
a { color: var(--gold); }
</style>
