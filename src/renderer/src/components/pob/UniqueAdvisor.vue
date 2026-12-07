<script setup lang="ts">
// Asesor de únicos: todos los únicos que caben en el hueco, ordenados por lo que más mejoran la
// build (DPS, EHP, vida, escudo o resistencias), calculado por PoB con tiradas medias.
import { computed, ref, watch } from 'vue'
import { Search } from 'lucide-vue-next'
import { api } from '../../store'
import { pob, type BuildSlot } from '../../pob/state'
import type { PobUniqueAdvice } from '../../../../shared/pob'
import { tr } from '../../../../shared/i18n'

const props = defineProps<{ slot: BuildSlot; slotName: string }>()
const emit = defineEmits<{ test: [raw: string] }>()

const list = ref<PobUniqueAdvice[]>([])
const busy = ref(false)
const error = ref('')
watch(
  () => [pob[props.slot]?.xml, props.slotName] as const,
  async ([xml, slotName]) => {
    if (!xml) return
    busy.value = true
    error.value = ''
    try {
      const r = await api.pob.uniqueAdvisor(xml, slotName)
      if (pob[props.slot]?.xml === xml && props.slotName === slotName) list.value = r
    } catch (e) {
      error.value = String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    } finally {
      busy.value = false
    }
  },
  { immediate: true },
)

type Key = 'dps' | 'ehp' | 'life' | 'es' | 'res'
const SORTS: { id: Key; label: string }[] = [
  { id: 'dps', label: 'DPS' }, { id: 'ehp', label: 'EHP' }, { id: 'life', label: tr('Vida') }, { id: 'es', label: tr('Escudo') }, { id: 'res', label: tr('Resistencias') },
]
const sort = ref<Key>('dps')
const onlyUsable = ref(true)
const q = ref('')
const shown = computed(() => {
  const t = q.value.trim().toLowerCase()
  return list.value
    .filter((u) => (!onlyUsable.value || u.canUse) && (!t || u.name.toLowerCase().includes(t) || u.base.toLowerCase().includes(t) || u.lines.some((l) => l.toLowerCase().includes(t))))
    .sort((a, b) => b[sort.value] - a[sort.value] || b.dps - a.dps)
    .slice(0, 40)
})
const nf = (v: number, d = 0) => v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })
const pct = (v: number) => (Math.abs(v) < 0.05 ? '=' : (v > 0 ? '+' : '') + nf(v, 1) + ' %')
const pts = (v: number) => (Math.abs(v) < 0.5 ? '=' : (v > 0 ? '+' : '') + nf(v))
const cls = (v: number, eps = 0.05) => (Math.abs(v) < eps ? 'same' : v > 0 ? 'up' : 'down')
</script>

<template>
  <div class="ua">
    <div class="top">
      <div class="seg">
        <span class="muted small">{{ $t('Ordenar por') }}</span>
        <button v-for="s in SORTS" :key="s.id" :class="{ on: sort === s.id }" @click="sort = s.id">{{ s.label }}</button>
      </div>
      <label class="chk"><input v-model="onlyUsable" type="checkbox" />{{ $t('Solo los que puedo llevar por nivel') }}</label>
      <div class="search"><Search /><input v-model="q" :placeholder="$t('Buscar…')" /></div>
    </div>
    <p v-if="error" class="error small">{{ error }}</p>
    <p v-else-if="busy" class="muted small">{{ $t('Probando cada único en la build…') }}</p>
    <p v-else-if="!shown.length" class="muted small">{{ $t('No hay únicos para este hueco con esos filtros.') }}</p>
    <div class="list">
      <div v-for="u in shown" :key="u.name" class="u">
        <div class="name">
          <b>{{ $gn(u.name) }}</b>
          <span class="muted small">{{ $gn(u.base) }}<template v-if="u.req"> {{ $t('· nivel {req}', { req: u.req }) }}</template></span>
          <div v-for="(l, i) in u.lines" :key="i" class="ln">{{ l }}</div>
        </div>
        <div class="nums">
          <span>{{ $t('DPS') }} <b :class="cls(u.dps)">{{ pct(u.dps) }}</b></span>
          <span>{{ $t('EHP') }} <b :class="cls(u.ehp)">{{ pct(u.ehp) }}</b></span>
          <span v-if="Math.abs(u.life) >= 0.5">{{ $t('Vida') }} <b :class="cls(u.life, 0.5)">{{ pts(u.life) }}</b></span>
          <span v-if="Math.abs(u.es) >= 0.5">{{ $t('Escudo') }} <b :class="cls(u.es, 0.5)">{{ pts(u.es) }}</b></span>
          <span v-if="Math.abs(u.res) >= 0.5">{{ $t('Res.') }} <b :class="cls(u.res, 0.5)">{{ pts(u.res) }} %</b></span>
        </div>
        <button class="btn sm" @click="emit('test', u.raw)">{{ $t('Probar') }}</button>
      </div>
    </div>
    <p class="muted small">{{ $t('Con tiradas medias. «Probar» lo carga para que veas todos los cambios y lo equipes.') }}</p>
  </div>
</template>

<style scoped>
.ua { display: flex; flex-direction: column; gap: 8px; }
.top { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.seg { display: flex; align-items: center; gap: 3px; padding: 3px 3px 3px 8px; border-radius: 9px; background: var(--bg-2); border: 1px solid var(--line); }
.seg button { background: transparent; border: 0; color: var(--muted); font: inherit; font-size: 13px; padding: 3px 9px; border-radius: 6px; cursor: pointer; }
.seg button.on { background: var(--bg-4); color: var(--gold-2); box-shadow: inset 0 0 0 1px rgba(201, 162, 75, 0.35); }
.chk { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); }
.search { display: flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--line); }
.search svg { width: 14px; height: 14px; color: var(--muted); }
.search input { background: transparent; border: 0; outline: none; color: var(--text); font: inherit; width: 140px; }
.list { display: flex; flex-direction: column; gap: 5px; max-height: 620px; overflow-y: auto; padding-right: 2px; }
.u { display: flex; align-items: center; gap: 12px; padding: 7px 10px; border-radius: 9px; background: var(--bg-2); border: 1px solid var(--line); }
.name { flex: 1; min-width: 0; display: flex; flex-direction: column; font-family: 'Fontin', var(--font); }
.name b { color: #af6025; font-size: 14.5px; }
.ln { font-size: 12.5px; color: #8888ff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nums { display: flex; flex-direction: column; align-items: flex-end; font-size: 12.5px; white-space: nowrap; }
.up { color: var(--good); } .down { color: var(--bad); } .same { color: var(--muted); }
</style>
