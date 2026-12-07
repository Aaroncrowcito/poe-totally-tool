<script setup lang="ts">
// Engarces de runa del objeto: qué lleva cada uno, cuántos engarces tiene y, al elegir uno, todas
// las runas y núcleos de alma que caben ordenados por lo que aportan (calculado por PoB).
import { computed, ref, watch } from 'vue'
import { Minus, Plus, X } from 'lucide-vue-next'
import { api } from '../../store'
import { pob, type BuildSlot } from '../../pob/state'
import { applyEdit, editBusy } from '../../pob/edit'
import type { PobItem, PobRuneOptions } from '../../../../shared/pob'

const props = defineProps<{ slot: BuildSlot; slotName: string; item: PobItem }>()

const count = computed(() => props.item.sockets ?? 0)
const runes = computed(() => Array.from({ length: count.value }, (_, i) => props.item.runes?.[i] ?? 'None'))
const pick = ref<number | null>(null)
const opts = ref<PobRuneOptions | null>(null)
const busy = ref(false)
const error = ref('')
watch(() => props.slotName, () => {
  pick.value = null
  opts.value = null
})

async function open(i: number) {
  pick.value = i
  await load()
}
async function load() {
  const b = pob[props.slot]
  if (!b || pick.value == null) return
  busy.value = true
  error.value = ''
  const xml = b.xml
  try {
    const r = await api.pob.runeOptions(xml, props.slotName, pick.value + 1)
    if (pob[props.slot]?.xml === xml) opts.value = r
  } catch (e) {
    error.value = String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  } finally {
    busy.value = false
  }
}
watch(() => pob[props.slot]?.xml, () => pick.value != null && load())

async function setRunes(list: string[], sockets: number) {
  await applyEdit(props.slot, [{ op: 'setRunes', slot: props.slotName, runes: list, sockets }])
}
async function put(name: string) {
  if (pick.value == null) return
  const list = [...runes.value]
  while (list.length <= pick.value) list.push('None')
  list[pick.value] = name
  await setRunes(list, Math.max(count.value, pick.value + 1))
}
async function clear(i: number) {
  const list = [...runes.value]
  list[i] = 'None'
  await setRunes(list, count.value)
}
async function setCount(n: number) {
  if (n < 0 || n > 4) return
  if (pick.value != null && pick.value >= n) pick.value = null
  await setRunes(runes.value.slice(0, n), n)
}

type Key = 'dps' | 'ehp' | 'life' | 'es' | 'res'
const sort = ref<Key>('dps')
const q = ref('')
const kind = ref<'' | 'Rune' | 'SoulCore'>('')
const list = computed(() => {
  const t = q.value.trim().toLowerCase()
  return (opts.value?.options ?? [])
    .filter((o) => (!kind.value || o.kind === kind.value) && (!t || o.name.toLowerCase().includes(t) || o.lines.some((l) => l.toLowerCase().includes(t))))
    .sort((a, b) => b[sort.value] - a[sort.value] || b.dps - a.dps || b.ehp - a.ehp)
    .slice(0, 30)
})
const nf = (v: number, d = 0) => v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })
const pct = (v: number) => (Math.abs(v) < 0.05 ? '=' : (v > 0 ? '+' : '') + nf(v, 1) + ' %')
const cls = (v: number) => (Math.abs(v) < 0.05 ? 'same' : v > 0 ? 'up' : 'down')
</script>

<template>
  <div class="rs">
    <div class="head">
      <b>{{ $t('Engarces de runa') }}</b>
      <div class="sockets">
        <button v-for="(r, i) in runes" :key="i" :class="['sk', { on: pick === i, empty: r === 'None' }]" :title="r === 'None' ? $t('Engarce vacío') : r" @click="open(i)">
          <span class="dot" />{{ r === 'None' ? $t('Vacío') : $gn(r) }}
          <X v-if="r !== 'None'" class="x" :title="$t('Quitar la runa')" @click.stop="clear(i)" />
        </button>
        <span v-if="!count" class="muted small">{{ $t('Sin engarces.') }}</span>
      </div>
      <span class="grow" />
      <span class="muted small">{{ $t('Engarces') }}</span>
      <button class="btn sm ghost icon" :disabled="!count || editBusy" :title="$t('Quitar un engarce')" @click="setCount(count - 1)"><Minus /></button>
      <span class="n">{{ count }}</span>
      <button class="btn sm ghost icon" :disabled="count >= 4 || editBusy" :title="$t('Añadir un engarce (con un Artificer\'s Orb o corrupción)')" @click="setCount(count + 1)"><Plus /></button>
    </div>

    <template v-if="pick != null">
      <div class="filters">
        <div class="seg">
          <button v-for="s in (['dps', 'ehp', 'life', 'es', 'res'] as const)" :key="s" :class="{ on: sort === s }" @click="sort = s">
            {{ { dps: 'DPS', ehp: 'EHP', life: $t('Vida'), es: $t('Escudo'), res: $t('Resist.') }[s] }}
          </button>
        </div>
        <div class="seg">
          <button :class="{ on: kind === '' }" @click="kind = ''">{{ $t('Todas') }}</button>
          <button :class="{ on: kind === 'Rune' }" @click="kind = 'Rune'">{{ $t('Runas') }}</button>
          <button :class="{ on: kind === 'SoulCore' }" @click="kind = 'SoulCore'">{{ $t('Núcleos de alma') }}</button>
        </div>
        <input v-model="q" class="q" :placeholder="$t('Buscar…')" />
      </div>
      <p v-if="error" class="error small">{{ error }}</p>
      <p v-else-if="busy && !opts" class="muted small">{{ $t('Probando cada runa…') }}</p>
      <div class="list">
        <div v-for="o in list" :key="o.name" class="o">
          <div class="txt">
            <b>{{ $gn(o.name) }}</b>
            <span v-for="(l, i) in o.lines" :key="i" :class="['ln', { bond: l.startsWith('Bonded:') }]">{{ l }}</span>
          </div>
          <div class="nums">
            <span>{{ $t('DPS') }} <b :class="cls(o.dps)">{{ pct(o.dps) }}</b></span>
            <span>{{ $t('EHP') }} <b :class="cls(o.ehp)">{{ pct(o.ehp) }}</b></span>
          </div>
          <button class="btn sm" :disabled="editBusy" @click="put(o.name)">{{ $t('Poner') }}</button>
        </div>
      </div>
      <p class="muted small">{{ $t('Cambio si la pones en el engarce {v} en lugar de lo que lleva.', { v: pick + 1 }) }}</p>
    </template>
    <p v-else-if="count" class="muted small">{{ $t('Elige un engarce para ver qué runa le viene mejor.') }}</p>
  </div>
</template>

<style scoped>
.rs { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); }
.head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.head > b { font-family: 'Fontin SmallCaps', var(--font); font-weight: normal; color: var(--gold); font-size: 14px; }
.sockets { display: flex; gap: 5px; flex-wrap: wrap; }
.sk { display: flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 999px; border: 1px solid var(--line); background: var(--bg-3, rgba(0, 0, 0, 0.2)); color: var(--text); font: inherit; font-size: 12.5px; cursor: pointer; font-family: 'Fontin', var(--font); }
.sk.on { border-color: var(--gold); }
.sk.empty { color: var(--muted); border-style: dashed; }
.sk .dot { width: 8px; height: 8px; border-radius: 50%; background: #6fb7d6; }
.sk.empty .dot { background: var(--dim); }
.sk .x { width: 12px; height: 12px; color: var(--muted); }
.sk .x:hover { color: var(--bad); }
.icon { padding: 3px 6px; }
.icon svg { width: 13px; height: 13px; }
.n { min-width: 14px; text-align: center; }
.filters { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.seg { display: flex; gap: 3px; padding: 3px; border-radius: 9px; background: var(--bg-3, rgba(0, 0, 0, 0.2)); border: 1px solid var(--line); }
.seg button { background: transparent; border: 0; color: var(--muted); font: inherit; font-size: 12.5px; padding: 2px 8px; border-radius: 6px; cursor: pointer; }
.seg button.on { background: var(--bg-4); color: var(--gold-2); box-shadow: inset 0 0 0 1px rgba(201, 162, 75, 0.35); }
.q { width: 150px; }
.list { display: flex; flex-direction: column; gap: 4px; max-height: 420px; overflow-y: auto; }
.o { display: flex; align-items: center; gap: 10px; padding: 6px 9px; border-radius: 8px; background: rgba(0, 0, 0, 0.18); border: 1px solid var(--line); }
.txt { flex: 1; min-width: 0; display: flex; flex-direction: column; font-family: 'Fontin', var(--font); }
.txt b { font-size: 13.5px; }
.ln { font-size: 12.5px; color: #8888ff; }
.ln.bond { color: var(--muted); }
.nums { display: flex; flex-direction: column; align-items: flex-end; font-size: 12.5px; white-space: nowrap; }
.up { color: var(--good); } .down { color: var(--bad); } .same { color: var(--muted); }
</style>
