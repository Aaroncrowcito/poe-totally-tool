<script setup lang="ts">
// Gemas de la build por grupo: activar o desactivar, nivel y calidad, añadir o quitar gemas y
// grupos, y elegir la habilidad principal (la que usan los cálculos de daño).
import { computed, onMounted, ref, watch } from 'vue'
import { ArrowDownWideNarrow, Plus, Star, Trash2, Trophy, X } from 'lucide-vue-next'
import { api } from '../../store'
import { pob, type BuildSlot } from '../../pob/state'
import { applyEdit, editBusy } from '../../pob/edit'
import { slotLabel } from '../../pob/labels'
import type { PobEditOp, PobGemInfo, PobGemInsights, PobSummary } from '../../../../shared/pob'
import { tr } from '../../../../shared/i18n'

const props = defineProps<{ slot: BuildSlot; summary: PobSummary }>()
const edit = (ops: PobEditOp[]) => applyEdit(props.slot, ops)

const gems = ref<PobGemInfo[]>([])
const byName = computed(() => new Map(gems.value.map((g) => [g.name, g])))
onMounted(async () => {
  try {
    gems.value = await api.pob.gemList()
  } catch {
    /* sin lista: se puede seguir editando lo que hay */
  }
})

// ---------- DPS por grupo y aporte de cada soporte ----------
const insights = ref<PobGemInsights | null>(null)
const insightsBusy = ref(false)
let insightsTimer: ReturnType<typeof setTimeout> | null = null
watch(
  () => pob[props.slot]?.xml,
  (xml) => {
    if (insightsTimer) clearTimeout(insightsTimer)
    if (!xml) return
    insightsTimer = setTimeout(async () => {
      insightsBusy.value = true
      try {
        const r = await api.pob.gemInsights(xml)
        if (pob[props.slot]?.xml === xml) insights.value = r
      } catch {
        insights.value = null
      } finally {
        insightsBusy.value = false
      }
    }, 600)
  },
  { immediate: true },
)
const groupDps = (i: number) => insights.value?.groups.find((g) => g.group === i)?.dps
const supportPct = (g: number, k: number) => insights.value?.supports.find((s) => s.group === g)?.list.find((x) => x.gem === k)?.pct
const best = computed(() => {
  const list = insights.value?.groups ?? []
  return list.reduce<{ group: number; dps: number } | null>((a, b) => (b.dps > (a?.dps ?? 0) ? b : a), null)
})
const sortSupports = ref(false)

const groups = computed(() =>
  props.summary.skills.map((g, i) => {
    let list = (Array.isArray(g.gems) ? g.gems : (Object.values(g.gems ?? {}) as typeof g.gems)).map((x, k) => ({ ...x, index: k + 1, info: byName.value.get(x.name), pct: x.support ? supportPct(i + 1, k + 1) : undefined }))
    if (sortSupports.value) list = [...list.filter((x) => !x.support), ...list.filter((x) => x.support).sort((a, b) => (b.pct ?? -1e9) - (a.pct ?? -1e9))]
    return {
      ...g,
      index: i + 1,
      main: props.summary.mainGroup ? props.summary.mainGroup === i + 1 : g.main,
      title: g.label || g.gems.find((x) => !x.support)?.name || tr('Grupo {n}', { n: i + 1 }),
      dps: groupDps(i + 1),
      gems: list,
    }
  }),
)
const nf = (v: number, d = 0) => v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })

// ---------- presets de nivel y calidad (solo gemas de habilidad) ----------
async function preset(g: (typeof groups.value)[number], level: number | null, quality: number) {
  const ops: PobEditOp[] = g.gems.filter((x) => !x.support).map((x) => (level == null ? { op: 'gem', group: g.index, gem: x.index, quality } : { op: 'gem', group: g.index, gem: x.index, level, quality }))
  if (ops.length) await edit(ops)
}

// ---------- buscador para añadir ----------
const adding = ref<number | 'new' | null>(null)
const q = ref('')
const results = computed(() => {
  const t = q.value.trim().toLowerCase()
  if (!t) return []
  const wantSupport = adding.value !== 'new'
  return gems.value
    .filter((g) => g.name.toLowerCase().includes(t))
    .sort((a, b) => Number(!a.name.toLowerCase().startsWith(t)) - Number(!b.name.toLowerCase().startsWith(t)) || Number(a.support !== wantSupport) - Number(b.support !== wantSupport))
    .slice(0, 12)
})
function openAdd(where: number | 'new') {
  adding.value = where
  q.value = ''
}
async function pick(g: PobGemInfo) {
  const where = adding.value
  adding.value = null
  await edit([{ op: 'addGem', group: where === 'new' ? undefined : (where ?? undefined), id: g.id }])
}

function num(e: Event, min: number, max: number) {
  const v = Math.round(Number((e.target as HTMLInputElement).value))
  return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : null
}
async function setLevel(g: number, gem: number, e: Event) {
  const v = num(e, 1, 40)
  if (v != null) await edit([{ op: 'gem', group: g, gem, level: v }])
}
async function setQuality(g: number, gem: number, e: Event) {
  const v = num(e, 0, 23)
  if (v != null) await edit([{ op: 'gem', group: g, gem, quality: v }])
}
async function removeGroup(g: number, title: string) {
  if (confirm(tr('¿Quitar el grupo «{title}»?', { title }))) await edit([{ op: 'removeGroup', group: g }])
}
const ATTR_CLASS: Record<string, string> = { str: 'str', dex: 'dex', int: 'int' }
</script>

<template>
  <div class="ge">
    <div class="top">
      <span class="muted small">{{ $t('La habilidad marcada con ★ es la principal: con ella calcula PoB el daño.') }}</span>
      <span class="grow" />
      <span v-if="editBusy || insightsBusy" class="muted small">{{ $t('Calculando…') }}</span>
      <button v-if="best && !groups.find((g) => g.index === best!.group)?.main" class="btn sm" :title="$t('Pasa a principal la habilidad con más DPS ({v})', { v: nf(best.dps) })" @click="edit([{ op: 'mainGroup', group: best.group }])"><Trophy />{{ $t('Usar la de más DPS') }}</button>
      <button :class="['btn', 'sm', sortSupports ? 'primary' : 'ghost']" :title="$t('Ordena las gemas de asistencia de cada grupo por lo que aportan')" @click="sortSupports = !sortSupports"><ArrowDownWideNarrow />{{ $t('Asistencias por DPS') }}</button>
      <button class="btn sm" @click="openAdd('new')"><Plus />{{ $t('Nuevo grupo') }}</button>
    </div>

    <div v-if="adding === 'new'" class="adder card">
      <input v-model="q" autofocus :placeholder="$t('Busca la gema de habilidad (p. ej. Lightning Arrow)…')" @keydown.esc="adding = null" />
      <div class="res">
        <button v-for="g in results" :key="g.id" :class="['gem-opt', ATTR_CLASS[g.attr ?? '']]" @click="pick(g)">
          {{ $gn(g.name) }}<span class="muted small">{{ g.support ? $t(' · asistencia') : g.spirit ? $t(' · espíritu') : '' }}</span>
        </button>
      </div>
    </div>

    <div class="groups">
      <div v-for="g in groups" :key="g.index" :class="['grp', { off: !g.enabled, main: g.main }]">
        <div class="gh">
          <button :class="['star', { on: g.main }]" :title="g.main ? 'Habilidad principal' : 'Usar como habilidad principal'" @click="!g.main && edit([{ op: 'mainGroup', group: g.index }])"><Star /></button>
          <b class="gt">{{ $gn(g.title) }}</b>
          <span v-if="g.slot" class="muted small">{{ slotLabel(g.slot) }}</span>
          <span class="grow" />
          <span v-if="g.dps" :class="['gdps', { best: best?.group === g.index }]" :title="$t('DPS si fuera la habilidad principal')">{{ $t('{v} DPS', { v: nf(g.dps) }) }}</span>
          <label class="tog" :title="g.enabled ? $t('Desactivar el grupo') : $t('Activar el grupo')">
            <input type="checkbox" :checked="g.enabled" @change="edit([{ op: 'groupEnabled', group: g.index, enabled: !g.enabled }])" />
          </label>
          <button class="icon" :title="$t('Quitar el grupo')" @click="removeGroup(g.index, g.title)"><Trash2 /></button>
        </div>
        <div class="gems">
          <div v-for="x in g.gems" :key="x.index" :class="['gem', { sup: x.support, off: !x.enabled }]">
            <input type="checkbox" :checked="x.enabled" :title="x.enabled ? 'Desactivar' : 'Activar'" @change="edit([{ op: 'gem', group: g.index, gem: x.index, enabled: !x.enabled }])" />
            <span v-if="x.pct != null" :class="['pct', x.pct > 0.05 ? 'up' : x.pct < -0.05 ? 'down' : 'same']" :title="$t('DPS que pierdes si quitas esta gema de asistencia')">{{ Math.abs(x.pct) < 0.05 ? '=' : (x.pct > 0 ? '+' : '') + nf(x.pct, 1) + ' %' }}</span>
            <span :class="['gn', ATTR_CLASS[x.info?.attr ?? ''], { unk: x.unknown }]" :title="x.unknown ? $t('Path of Building no reconoce esta gema: no cuenta en los cálculos') : ''">{{ $gn(x.name) }}<template v-if="x.unknown"> ?</template></span>
            <label class="nv" :title="$t('Nivel')">{{ $t('nv') }} <input type="number" :value="x.level" min="1" max="40" @change="setLevel(g.index, x.index, $event)" /></label>
            <label class="nv" :title="$t('Calidad')">{{ $t('cal') }} <input type="number" :value="x.quality" min="0" max="23" @change="setQuality(g.index, x.index, $event)" /></label>
            <button class="icon" :title="$t('Quitar la gema')" @click="edit([{ op: 'removeGem', group: g.index, gem: x.index }])"><X /></button>
          </div>
          <div v-if="adding === g.index" class="adder">
            <input v-model="q" autofocus :placeholder="$t('Busca una gema…')" @keydown.esc="adding = null" />
            <div class="res">
              <button v-for="r in results" :key="r.id" :class="['gem-opt', ATTR_CLASS[r.attr ?? '']]" @click="pick(r)">
                {{ $gn(r.name) }}<span class="muted small">{{ r.support ? $t(' · asistencia') : '' }}</span>
              </button>
            </div>
          </div>
          <div v-else class="foot">
            <button class="add" @click="openAdd(g.index)"><Plus />{{ $t('Añadir gema') }}</button>
            <span class="grow" />
            <button class="pre" :title="$t('Gemas de habilidad a nivel 20 y calidad 20')" @click="preset(g, 20, 20)">20/20</button>
            <button class="pre" :title="$t('Nivel 21 (corrupta) y calidad 20')" @click="preset(g, 21, 20)">21/20</button>
            <button class="pre" :title="$t('Calidad 0')" @click="preset(g, null, 0)">{{ $t('Cal. 0') }}</button>
          </div>
        </div>
      </div>
    </div>
    <p v-if="!groups.length" class="muted">{{ $t('Esta build no tiene gemas. Empieza con «Nuevo grupo».') }}</p>
  </div>
</template>

<style scoped>
.ge { display: flex; flex-direction: column; gap: 10px; }
.top { display: flex; align-items: center; gap: 10px; }
.btn svg { width: 14px; height: 14px; }
.groups { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 10px; }
.grp { border-radius: 12px; border: 1px solid var(--line); background: var(--bg-2); padding: 8px 10px 10px; }
.grp.main { border-color: rgba(201, 162, 75, 0.55); box-shadow: 0 0 18px rgba(201, 162, 75, 0.07); }
.grp.off { opacity: 0.55; }
.gh { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; }
.gt { font-family: 'Fontin SmallCaps', var(--font); font-weight: normal; color: var(--gold-2); font-size: 15px; }
.star, .icon { background: transparent; border: 0; padding: 2px; cursor: pointer; color: var(--dim); display: grid; place-items: center; }
.star svg, .icon svg { width: 15px; height: 15px; }
.star.on { color: var(--gold-2); }
.star.on svg { fill: var(--gold-2); }
.star:hover, .icon:hover { color: var(--text); }
.gems { display: flex; flex-direction: column; gap: 3px; }
.gem { display: flex; align-items: center; gap: 6px; padding: 3px 6px; border-radius: 7px; background: var(--bg-1); font-family: 'Fontin', var(--font); }
.gem.sup { margin-left: 14px; }
.gem.off .gn { text-decoration: line-through; opacity: 0.6; }
.gn { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nv { display: flex; align-items: center; gap: 3px; color: var(--muted); font-size: 11.5px; }
.nv input { width: 40px; padding: 1px 3px; font-size: 12.5px; text-align: right; }
.add { align-self: flex-start; display: flex; align-items: center; gap: 4px; background: transparent; border: 1px dashed var(--line-2); color: var(--muted); font: inherit; font-size: 12.5px; padding: 3px 10px; border-radius: 7px; cursor: pointer; margin-top: 3px; }
.add:hover { color: var(--gold-2); border-color: var(--gold); }
.add svg { width: 13px; height: 13px; }
.adder { display: flex; flex-direction: column; gap: 4px; margin-top: 4px; }
.adder input { width: 100%; }
.res { display: flex; flex-direction: column; max-height: 260px; overflow: auto; }
.gem-opt { color: var(--text); text-align: left; background: transparent; border: 0; padding: 4px 8px; border-radius: 6px; cursor: pointer; font: inherit; font-family: 'Fontin', var(--font); }
.gem-opt:hover { background: var(--bg-3); }
.tog input { cursor: pointer; }
.foot { display: flex; align-items: center; gap: 4px; }
.pre { background: transparent; border: 1px solid var(--line); color: var(--muted); font: inherit; font-size: 11.5px; padding: 2px 7px; border-radius: 6px; cursor: pointer; margin-top: 3px; }
.pre:hover { color: var(--gold-2); border-color: var(--gold); }
.gdps { font-size: 12px; color: var(--muted); padding: 0 6px; border-radius: 999px; border: 1px solid var(--line); }
.gdps.best { color: var(--gold-2); border-color: rgba(201, 162, 75, 0.5); }
.pct { font-size: 11px; text-align: right; font-variant-numeric: tabular-nums; }
.up { color: var(--good); } .down { color: var(--bad); } .same { color: var(--muted); }
.gn.unk { color: var(--bad); font-style: italic; }
.str { color: #e0866f; }
.dex { color: #8fd18a; }
.int { color: #7fa4f0; }
</style>
