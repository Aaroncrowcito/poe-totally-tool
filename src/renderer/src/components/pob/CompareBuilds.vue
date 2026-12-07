<script setup lang="ts">
// Guía vs personaje actual: stats, equipo hueco a hueco, gemas y árbol de pasivas.
import { computed, reactive, ref, watch } from 'vue'
import { api } from '../../store'
import { pob, summaryOf, treeOf } from '../../pob/state'
import { KEY_STATS, RARITY_COLOR, slotLabel, statLabel } from '../../pob/labels'
import { classArt, itemArt } from '../../pob/itemArt'
import { formatPob, type PobItem, type PobSlotCompare, type PobStat, type PobSummary, type PobTreeGeometry } from '../../../../shared/pob'
import ChangeList from './ChangeList.vue'
import Paperdoll from './Paperdoll.vue'
import ItemTooltip from './ItemTooltip.vue'
import PassiveTreeView, { type TreeViewState } from './PassiveTreeView.vue'
import { tr } from '../../../../shared/i18n'

const guide = ref<PobSummary | null>(null)
const mine = ref<PobSummary | null>(null)
const error = ref('')
const section = ref<'stats' | 'gear' | 'gems' | 'tree'>('stats')

watch(
  () => [pob.guide?.xml, pob.current?.xml],
  async () => {
    guide.value = mine.value = null
    error.value = ''
    if (!pob.guide || !pob.current) return
    try {
      ;[guide.value, mine.value] = await Promise.all([summaryOf(pob.guide), summaryOf(pob.current)])
    } catch (e) {
      error.value = String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    }
  },
  { immediate: true },
)

// ---------- stats ----------
const KEY_IDS = new Set(KEY_STATS.flatMap((k) => k.stats))
interface Row { stat: string; label: string; g?: PobStat; m?: PobStat }
const rows = computed<Row[]>(() => {
  if (!guide.value || !mine.value) return []
  const map = new Map<string, Row>()
  for (const s of guide.value.stats) map.set(s.stat, { stat: s.stat, label: s.label, g: s })
  for (const s of mine.value.stats) {
    const r = map.get(s.stat)
    if (r) r.m = s
    else map.set(s.stat, { stat: s.stat, label: s.label, m: s })
  }
  // Sin interés si las dos valen 0.
  return [...map.values()].filter((r) => (r.g?.value ?? 0) !== 0 || (r.m?.value ?? 0) !== 0)
})
const keyRows = computed(() => rows.value.filter((r) => KEY_IDS.has(r.stat)))
const otherRows = computed(() => rows.value.filter((r) => !KEY_IDS.has(r.stat)))
const fmtStat = (s?: PobStat) => (s ? formatPob(s.value, s.fmt, s.pc) : '—')
function diffOf(r: Row) {
  const s = r.g ?? r.m!
  const d = (r.m?.value ?? 0) - (r.g?.value ?? 0)
  if (Math.abs(d) < 0.001) return { text: '=', cls: 'eq' }
  const good = s.lowerIsBetter ? d < 0 : d > 0
  return { text: formatPob(d, s.fmt, s.pc, true), cls: good ? 'up' : 'down' }
}

// ---------- equipo ----------
const slots = computed(() => {
  if (!guide.value || !mine.value) return []
  const names = [...new Set([...guide.value.items.map((i) => i.slot!), ...mine.value.items.map((i) => i.slot!)])]
  return names.map((slot) => ({
    slot,
    g: guide.value!.items.find((i) => i.slot === slot) ?? null,
    m: mine.value!.items.find((i) => i.slot === slot) ?? null,
  }))
})
const tried = ref<Record<string, PobSlotCompare | string>>({})
async function tryGuideItem(slot: string, item: PobItem) {
  tried.value = { ...tried.value, [slot]: tr('Calculando…') }
  try {
    const r = await api.pob.compareItem(pob.current!.xml, item.raw)
    tried.value = { ...tried.value, [slot]: r.slots.find((s) => s.slot === slot) ?? r.slots[0] ?? tr('No cabe en ningún hueco de tu build.') }
  } catch (e) {
    tried.value = { ...tried.value, [slot]: String(e instanceof Error ? e.message : e) }
  }
}
const itemName = (i: PobItem | null) => (i ? i.title || i.name.split(',')[0] : '')

// ---------- gemas ----------
const gemSets = computed(() => {
  if (!guide.value || !mine.value) return null
  const have = new Map<string, number>()
  for (const g of mine.value.skills.flatMap((s) => s.gems)) have.set(g.name, Math.max(have.get(g.name) ?? 0, g.level))
  const want = new Set(guide.value.skills.flatMap((s) => s.gems.map((g) => g.name)))
  return {
    groups: guide.value.skills.filter((s) => s.gems.length),
    have,
    extra: [...have.keys()].filter((n) => !want.has(n)),
  }
})

// ---------- árbol ----------
const tree = computed(() => {
  if (!guide.value || !mine.value) return null
  const g = guide.value.tree, m = mine.value.tree
  const missing = (a: string[], b: string[]) => a.filter((x) => !b.includes(x))
  return {
    points: [g.points, m.points],
    keyMissing: missing(g.keystones, m.keystones), keyExtra: missing(m.keystones, g.keystones),
    notMissing: missing(g.notables, m.notables), notExtra: missing(m.notables, g.notables),
    ascMissing: missing(g.ascendancy, m.ascendancy),
    shared: g.nodes.filter((n) => m.nodes.includes(n)).length,
    total: g.nodes.length,
  }
})
// Visor: geometría del árbol de cada build (pueden ser versiones distintas del árbol).
const treeMode = ref<'overlay' | 'side'>('overlay')
const geoms = ref<[PobTreeGeometry, PobTreeGeometry] | null>(null)
const geomError = ref('')
const treeView = reactive<TreeViewState>({ x: 0, y: 0, s: 0 })
watch(
  () => [section.value, guide.value, mine.value] as const,
  async ([sec, g, m]) => {
    if (sec !== 'tree' || !g || !m || geoms.value) return
    try {
      geoms.value = await Promise.all([treeOf(pob.guide!, g.tree.version), treeOf(pob.current!, m.tree.version)])
    } catch (e) {
      geomError.value = String(e instanceof Error ? e.message : e)
    }
  },
)
watch([guide, mine], () => {
  geoms.value = null
  treeView.s = 0
})
watch(treeMode, () => (treeView.s = 0))
const focusIds = computed(() => (guide.value && mine.value ? [...new Set([...guide.value.tree.alloc, ...mine.value.tree.alloc])] : []))

// Tooltip de los objetos de la lista de huecos.
const hoverItem = ref<{ item: PobItem; x: number; y: number } | null>(null)
const hoverAt = (item: PobItem | null, e: MouseEvent) => (hoverItem.value = item ? { item, x: e.clientX, y: e.clientY } : null)
const selSlot = ref<string | null>(null)
function pickSlot(slot: string) {
  selSlot.value = slot
  document.getElementById('slot-' + slot.replace(/\s/g, '-'))?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

const who = (s: PobSummary) => `${s.ascendancy && s.ascendancy !== 'None' ? s.ascendancy : s.className} · nv ${s.level}`
</script>

<template>
  <div>
    <div v-if="!pob.guide || !pob.current" class="card muted">
      {{ $t('Importa la build de la guía y la de tu personaje en la pestaña') }} <b>{{ $t('Importar') }}</b> {{ $t('para compararlas.') }}
    </div>
    <p v-else-if="error" class="error">{{ error }}</p>
    <p v-else-if="!guide || !mine" class="muted">{{ $t('Calculando las dos builds…') }}</p>
    <template v-else>
      <div class="vs">
        <div><img v-if="classArt(guide.className, guide.ascendancy)" :src="classArt(guide.className, guide.ascendancy)!" class="pt" alt="" /><span class="col"><span class="muted small">{{ $t('Guía') }}</span><b>{{ $gn(who(guide)) }}</b><span class="muted small">{{ $gn(guide.mainSkill) }}</span></span></div>
        <span class="muted">{{ $t('vs') }}</span>
        <div><img v-if="classArt(mine.className, mine.ascendancy)" :src="classArt(mine.className, mine.ascendancy)!" class="pt" alt="" /><span class="col"><span class="muted small">{{ $t('Tu personaje') }}</span><b>{{ $gn(who(mine)) }}</b><span class="muted small">{{ $gn(mine.mainSkill) }}</span></span></div>
      </div>
      <p v-if="guide.mainSkill !== mine.mainSkill" class="muted small">
        {{ $t('Ojo: la habilidad principal no es la misma; el daño compara habilidades distintas.') }}
      </p>

      <div class="seg sections">
        <button :class="{ on: section === 'stats' }" @click="section = 'stats'">{{ $t('Stats') }}</button>
        <button :class="{ on: section === 'gear' }" @click="section = 'gear'">{{ $t('Equipo') }}</button>
        <button :class="{ on: section === 'gems' }" @click="section = 'gems'">{{ $t('Gemas') }}</button>
        <button :class="{ on: section === 'tree' }" @click="section = 'tree'">{{ $t('Árbol') }}</button>
      </div>

      <!-- Stats -->
      <div v-if="section === 'stats'" class="card table">
        <div class="tr th"><span>{{ $t('Stat') }}</span><span>{{ $t('Guía') }}</span><span>{{ $t('Tú') }}</span><span>{{ $t('Diferencia') }}</span></div>
        <div v-for="r in keyRows" :key="r.stat" class="tr key">
          <span>{{ statLabel(r.label) }}</span><span>{{ fmtStat(r.g) }}</span><span>{{ fmtStat(r.m) }}</span>
          <b :class="diffOf(r).cls">{{ diffOf(r).text }}</b>
        </div>
        <div v-for="r in otherRows" :key="r.stat" class="tr">
          <span>{{ statLabel(r.label) }}</span><span>{{ fmtStat(r.g) }}</span><span>{{ fmtStat(r.m) }}</span>
          <b :class="diffOf(r).cls">{{ diffOf(r).text }}</b>
        </div>
      </div>

      <!-- Equipo -->
      <template v-else-if="section === 'gear'">
        <div class="dolls card">
          <Paperdoll :items="guide.items" :title="$t('Guía')" :selected="selSlot" @select="pickSlot" />
          <Paperdoll :items="mine.items" :title="$t('Tu personaje')" :selected="selSlot" @select="pickSlot" />
        </div>
        <p class="muted small">{{ $t('Pasa el ratón por un objeto para ver sus modificadores; haz clic para ir a ese hueco y probar el de la guía en tu build.') }}</p>
        <div class="gear">
          <div v-for="s in slots" :id="'slot-' + s.slot.replace(/\s/g, '-')" :key="s.slot" :class="['card', 'slot', { sel: selSlot === s.slot }]">
            <div class="slot-head">
              <b>{{ slotLabel(s.slot) }}</b>
              <button v-if="s.g" class="btn sm" :title="$t('Calcula cómo cambiaría tu build con el objeto de la guía')" @click="tryGuideItem(s.slot, s.g)">{{ $t('Probar el de la guía en mi build') }}</button>
            </div>
            <div class="pair">
              <div v-for="(it, k) in [s.g, s.m]" :key="k" class="it" @mousemove="hoverAt(it, $event)" @mouseleave="hoverItem = null">
                <img v-if="itemArt(it)" :src="itemArt(it)!" alt="" class="thumb" />
                <div>
                  <span class="muted small">{{ k ? $t('Tú') : $t('Guía') }}</span>
                  <span :style="{ color: RARITY_COLOR[it?.rarity ?? ''] }">{{ itemName(it) || '—' }}</span>
                  <span class="muted small">{{ $gn(it?.base) }}</span>
                </div>
              </div>
            </div>
            <template v-if="tried[s.slot]">
              <p v-if="typeof tried[s.slot] === 'string'" class="muted small">{{ tried[s.slot] }}</p>
              <ChangeList v-else :changes="(tried[s.slot] as PobSlotCompare).changes" :limit="12" />
            </template>
          </div>
        </div>
        <ItemTooltip v-if="hoverItem" :item="hoverItem.item" :x="hoverItem.x" :y="hoverItem.y" />
      </template>

      <!-- Gemas -->
      <div v-else-if="section === 'gems' && gemSets" class="gems">
        <div v-for="(g, i) in gemSets.groups" :key="i" class="card">
          <b>{{ g.label || $t('Grupo') }}</b><span v-if="g.main" class="pill on tiny">{{ $t('principal') }}</span>
          <div class="gemlist">
            <span v-for="gem in g.gems" :key="gem.name" :class="['gem', { sup: gem.support, miss: !gemSets.have.has(gem.name) }]"
              :title="gemSets.have.has(gem.name) ? $t('Tú: nivel {v}', { v: gemSets.have.get(gem.name) }) : $t('No la tienes')">
              {{ $gn(gem.name) }} <span class="muted small">{{ gem.level }}<template v-if="gemSets.have.has(gem.name)">/{{ gemSets.have.get(gem.name) }}</template></span>
            </span>
          </div>
        </div>
        <div v-if="gemSets.extra.length" class="card">
          <b>{{ $t('Tienes y la guía no usa') }}</b>
          <div class="gemlist"><span v-for="n in gemSets.extra" :key="n" class="gem extra">{{ n }}</span></div>
        </div>
        <p class="muted small">{{ $t('Tachadas: gemas de la guía que no tienes. "nivel guía/tuyo".') }}</p>
      </div>

      <!-- Árbol -->
      <div v-else-if="section === 'tree' && tree" class="tree">
        <div class="tree-bar">
          <div class="seg">
            <button :class="{ on: treeMode === 'overlay' }" @click="treeMode = 'overlay'">{{ $t('Superpuestos') }}</button>
            <button :class="{ on: treeMode === 'side' }" @click="treeMode = 'side'">{{ $t('Lado a lado') }}</button>
          </div>
          <div v-if="treeMode === 'overlay'" class="legend small">
            <span><i class="lg on" />{{ $t('En las dos') }}</span><span><i class="lg g" />{{ $t('Te falta (guía)') }}</span><span><i class="lg m" />{{ $t('Solo tú') }}</span>
          </div>
          <span v-else class="muted small">{{ $t('Los dos árboles se mueven a la vez.') }}</span>
        </div>
        <p v-if="geomError" class="error">{{ geomError }}</p>
        <p v-else-if="!geoms" class="muted">{{ $t('Cargando el árbol de pasivas…') }}</p>
        <PassiveTreeView
          v-else-if="treeMode === 'overlay'"
          :geom="geoms[0]" :ascendancy="guide.ascendancy" :alloc="guide.tree.alloc" :other="mine.tree.alloc"
          :overrides="[guide.tree.overrides, mine.tree.overrides]" :view="treeView" :focus="focusIds" :height="560"
        />
        <div v-else class="cols">
          <PassiveTreeView :geom="geoms[0]" :ascendancy="guide.ascendancy" :alloc="guide.tree.alloc" :overrides="[guide.tree.overrides]" :view="treeView" :focus="focusIds" :title="$t('Guía')" :height="500" />
          <PassiveTreeView :geom="geoms[1]" :ascendancy="mine.ascendancy" :alloc="mine.tree.alloc" :overrides="[mine.tree.overrides]" :view="treeView" :focus="focusIds" :title="$t('Tu personaje')" :height="500" />
        </div>
        <p class="muted small">{{ $t('Rueda: zoom · arrastrar: mover · pasa el ratón por un nodo para ver qué da.') }}</p>
        <div class="card">
          <div class="row"><span class="grow">{{ $t('Puntos de pasiva') }}</span><b>{{ tree.points[0] }}</b><span class="muted">{{ $t('guía ·') }}</span><b>{{ tree.points[1] }}</b><span class="muted">{{ $t('tú') }}</span></div>
          <div class="row"><span class="grow">{{ $t('Nodos de la guía que ya tienes') }}</span><b>{{ tree.shared }} / {{ tree.total }}</b></div>
        </div>
        <div class="cols">
          <div class="card">
            <b class="miss-t">{{ $t('Te faltan') }}</b>
            <p v-if="tree.ascMissing.length"><span class="muted small">{{ $t('Ascendencia:') }}</span> {{ tree.ascMissing.join(' · ') }}</p>
            <p v-if="tree.keyMissing.length"><span class="muted small">{{ $t('Piedras angulares:') }}</span> {{ tree.keyMissing.join(' · ') }}</p>
            <p><span class="muted small">{{ $t('Notables:') }}</span> {{ tree.notMissing.map($gn).join(' · ') || $t('ninguno') }}</p>
          </div>
          <div class="card">
            <b class="extra-t">{{ $t('Tienes y la guía no') }}</b>
            <p v-if="tree.keyExtra.length"><span class="muted small">{{ $t('Piedras angulares:') }}</span> {{ tree.keyExtra.join(' · ') }}</p>
            <p><span class="muted small">{{ $t('Notables:') }}</span> {{ tree.notExtra.join(' · ') || 'ninguno' }}</p>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.vs { display: flex; align-items: center; gap: 16px; margin-bottom: 8px; }
.vs > div { display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); flex: 1; }
.vs b { color: var(--gold-2); font-size: 16px; }
.vs .col { display: flex; flex-direction: column; }
.pt { width: 52px; height: 52px; border-radius: 50%; border: 1px solid rgba(201, 162, 75, 0.5); flex: none; }
.seg { display: inline-flex; gap: 3px; padding: 3px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); margin: 6px 0 10px; }
.seg button { background: transparent; border: 0; color: var(--muted); font: inherit; padding: 4px 12px; border-radius: 7px; cursor: pointer; }
.seg button.on { background: var(--bg-4); color: var(--gold-2); box-shadow: inset 0 0 0 1px rgba(201, 162, 75, 0.35); }
.table { padding: 6px; }
.tr { display: grid; grid-template-columns: 1fr 120px 120px 120px; gap: 8px; padding: 4px 8px; border-radius: 6px; }
.tr:hover { background: var(--bg-3); }
.tr > :not(:first-child) { text-align: right; }
.th { color: var(--muted); font-size: 12px; border-bottom: 1px solid var(--line); border-radius: 0; }
.key { font-weight: 600; }
.up { color: var(--good); }
.down { color: var(--bad); }
.eq { color: var(--muted); }
.gear { display: grid; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); gap: 10px; }
.slot-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 6px; }
.slot-head b { font-family: 'Fontin SmallCaps', var(--font); color: var(--gold); }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 6px; }
.pair > div { display: flex; flex-direction: column; }
.gems { display: flex; flex-direction: column; gap: 8px; }
.gemlist { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.gem { padding: 3px 8px; border-radius: 6px; background: var(--bg-2); border: 1px solid var(--line); }
.gem.sup { border-color: rgba(136, 136, 255, 0.35); }
.gem.miss { color: var(--bad); text-decoration: line-through; text-decoration-color: rgba(224, 108, 95, 0.6); }
.gem.extra { color: var(--muted); }
.tiny { font-size: 11px; padding: 1px 6px; margin-left: 6px; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px; }
.tree p { margin: 6px 0; line-height: 1.5; }
.miss-t { color: var(--bad); }
.extra-t { color: var(--muted); }
.dolls { display: flex; justify-content: space-around; flex-wrap: wrap; gap: 16px; padding: 12px; margin-bottom: 6px; }
.slot.sel { border-color: var(--gold); }
.it { display: flex; gap: 8px; align-items: center; cursor: default; }
.it > div { display: flex; flex-direction: column; min-width: 0; }
.thumb { width: 40px; height: 40px; object-fit: contain; flex: none; }
.tree-bar { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.legend { display: flex; gap: 12px; color: var(--text); padding: 5px 12px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); }
.legend span { display: inline-flex; align-items: center; gap: 5px; }
.lg { width: 11px; height: 11px; border-radius: 50%; display: inline-block; }
.lg.on { background: #d8b25a; }
.lg.g { background: #2c5ea8; box-shadow: 0 0 0 1px #8dbcff; }
.lg.m { background: #93372c; box-shadow: 0 0 0 1px #f08a7e; }
</style>
