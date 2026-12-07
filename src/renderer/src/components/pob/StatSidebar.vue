<script setup lang="ts">
// Columna de stats de una build, como la barra lateral de Path of Building pero agrupada:
// daño, reservas (vida, escudo, maná, espíritu) con barras, defensa, resistencias hasta el
// máximo y atributos con lo que piden las gemas y objetos.
import { computed } from 'vue'
import { formatPob, type PobStat, type PobSummary } from '../../../../shared/pob'
import { statLabel } from '../../pob/labels'
import { tr } from '../../../../shared/i18n'

const props = defineProps<{ summary: PobSummary }>()

const ATTR = new Set(['Str', 'Dex', 'Int', 'ReqStr', 'ReqDex', 'ReqInt', 'Omni', 'ReqOmni'])
const POOLS = new Set(['Life', 'EnergyShield', 'Mana', 'Spirit', 'LifeUnreserved', 'ManaUnreserved', 'SpiritUnreserved', 'LifeUnreservedPercent', 'ManaUnreservedPercent', 'SpiritUnreservedPercent', 'Ward'])
const RES = /^(Fire|Cold|Lightning|Chaos)Resist/
const DPS_KEYS = ['FullDPS', 'CombinedDPS', 'TotalDPS', 'TotalDot']

const raw = computed(() => props.summary.raw ?? {})
const n = (k: string) => raw.value[k] ?? 0
const nf = (v: number) => Math.round(v).toLocaleString('es-ES')
const show = (st: PobStat) => formatPob(st.value, st.fmt, st.pc)

const dps = computed(() => {
  for (const k of DPS_KEYS) {
    const st = props.summary.stats.find((x) => x.stat === k)
    if (st && st.value > 0) return { value: show(st), label: statLabel(st.label) }
  }
  return null
})

const groups = computed(() => {
  const stats = props.summary.stats
  const firstAttr = stats.findIndex((st) => ATTR.has(st.stat))
  const cut = firstAttr < 0 ? stats.findIndex((st) => st.stat === 'Life') : firstAttr
  const offence = (cut < 0 ? stats : stats.slice(0, cut)).filter((st) => !DPS_KEYS.includes(st.stat) || st.stat === 'TotalDot')
  const defence = (cut < 0 ? [] : stats.slice(cut)).filter((st) => !ATTR.has(st.stat) && !POOLS.has(st.stat) && !RES.test(st.stat))
  return { offence, defence }
})

const pools = computed(() => {
  const out: { key: string; label: string; total: number; free?: number; cls: string }[] = []
  if (n('Life') > 1) out.push({ key: 'life', label: tr('Vida'), total: n('Life'), cls: 'life' })
  if (n('EnergyShield') > 0) out.push({ key: 'es', label: tr('Escudo de energía'), total: n('EnergyShield'), cls: 'es' })
  if (n('Ward') > 0) out.push({ key: 'ward', label: 'Ward', total: n('Ward'), cls: 'ward' })
  if (n('Mana') > 0) out.push({ key: 'mana', label: tr('Maná'), total: n('Mana'), free: raw.value.ManaUnreserved, cls: 'mana' })
  if (n('Spirit') > 0 || n('SpiritUnreserved') < 0) out.push({ key: 'spirit', label: tr('Espíritu'), total: n('Spirit'), free: raw.value.SpiritUnreserved, cls: 'spirit' })
  return out.map((p) => {
    const free = p.free ?? p.total
    const reserved = p.total - free
    return {
      ...p,
      text: p.free !== undefined && reserved > 0 ? `${nf(free)} / ${nf(p.total)}` : nf(p.total),
      sub: p.free !== undefined && reserved > 0 ? `reservado ${nf(reserved)} (${Math.round((reserved / Math.max(1, p.total)) * 100)} %)` : '',
      freePct: Math.max(0, Math.min(100, (free / Math.max(1, p.total)) * 100)),
      over: free < 0,
    }
  })
})

const RES_ROWS = [
  { key: 'Fire', label: tr('Fuego'), cls: 'fire' },
  { key: 'Cold', label: tr('Hielo'), cls: 'cold' },
  { key: 'Lightning', label: tr('Rayo'), cls: 'light' },
  { key: 'Chaos', label: tr('Caos'), cls: 'chaos' },
]
const resists = computed(() =>
  RES_ROWS.filter((r) => (r.key + 'Resist') in raw.value).map((r) => {
    const v = n(r.key + 'Resist')
    const max = v + n('Missing' + r.key + 'Resist')
    const over = n(r.key + 'ResistOverCap')
    return {
      ...r, v, max, over, capped: v >= max,
      chaosImmune: r.key === 'Chaos' && !!raw.value.ChaosInoculation,
      pct: Math.max(0, Math.min(100, (v / 90) * 100)),
      maxPct: Math.max(0, Math.min(100, (max / 90) * 100)),
    }
  }),
)

const attrs = computed(() =>
  [
    { key: 'Str', label: tr('Fuerza'), cls: 'str' },
    { key: 'Dex', label: tr('Destreza'), cls: 'dex' },
    { key: 'Int', label: tr('Inteligencia'), cls: 'int' },
  ].map((a) => ({ ...a, v: n(a.key), req: n('Req' + a.key), short: n('Req' + a.key) > n(a.key) })),
)

const points = computed(() => props.summary.points)
</script>

<template>
  <aside class="side">
    <section class="dps">
      <div class="k">{{ dps?.label ?? $t('Daño') }}</div>
      <div class="big">{{ dps?.value ?? '—' }}</div>
      <div v-if="summary.mainSkill" class="muted small">{{ $gn(summary.mainSkill) }}</div>
    </section>

    <section v-if="groups.offence.length">
      <h4>{{ $t('Ataque') }}</h4>
      <div v-for="st in groups.offence" :key="st.stat + st.label" class="line">
        <span>{{ statLabel(st.label) }}</span><b>{{ show(st) }}</b>
      </div>
    </section>

    <section v-if="pools.length">
      <h4>{{ $t('Reservas') }}</h4>
      <div v-for="p in pools" :key="p.key" class="pool">
        <div class="line"><span>{{ p.label }}</span><b :class="{ bad: p.over }">{{ p.text }}</b></div>
        <div :class="['bar', p.cls]"><div :style="{ width: p.freePct + '%' }" /></div>
        <div v-if="p.sub" class="muted tiny">{{ p.sub }}</div>
      </div>
    </section>

    <section>
      <h4>{{ $t('Resistencias') }}</h4>
      <div v-for="r in resists" :key="r.key" class="res">
        <div class="line">
          <span>{{ r.label }}</span>
          <b v-if="r.chaosImmune" class="good">{{ $t('Inmune') }}</b>
          <b v-else :class="{ good: r.capped, bad: r.v < 0 }">
            {{ r.v }} %<span class="muted"> / {{ r.max }} %</span>
            <span v-if="r.over > 0" class="over" :title="'Te sobra ' + r.over + $t(' % por encima del máximo')"> +{{ r.over }}</span>
          </b>
        </div>
        <div :class="['bar', 'r-' + r.cls]">
          <div :style="{ width: r.pct + '%' }" />
          <i :style="{ left: r.maxPct + '%' }" />
        </div>
      </div>
    </section>

    <section v-if="groups.defence.length">
      <h4>{{ $t('Defensa') }}</h4>
      <div v-for="st in groups.defence" :key="st.stat + st.label" class="line">
        <span>{{ statLabel(st.label) }}</span><b>{{ show(st) }}</b>
      </div>
    </section>

    <section>
      <h4>{{ $t('Atributos') }}</h4>
      <div v-for="a in attrs" :key="a.key" class="line">
        <span :class="a.cls">{{ a.label }}</span>
        <b :class="{ bad: a.short }">{{ nf(a.v) }}<span v-if="a.req" class="muted"> {{ $t('/ pide {v}', { v: nf(a.req) }) }}</span></b>
      </div>
    </section>

    <section v-if="points">
      <h4>{{ $t('Pasivas') }}</h4>
      <div class="line">
        <span>{{ $t('Puntos') }}</span>
        <b :class="{ bad: points.used > points.available, good: points.used === points.available }">{{ points.used }} / {{ points.available }}</b>
      </div>
      <div class="line"><span>{{ $t('Ascendencia') }}</span><b>{{ points.asc }} / {{ points.ascMax }}</b></div>
      <div v-if="points.ws1 || points.ws2" class="line"><span>{{ $t('Sets de armas') }}</span><b>{{ points.ws1 }} · {{ points.ws2 }} / {{ points.wsMax }}</b></div>
    </section>
  </aside>
</template>

<style scoped>
.side { display: flex; flex-direction: column; gap: 10px; }
section { padding: 10px 12px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); }
h4 { margin: 0 0 6px; font-family: 'Fontin SmallCaps', var(--font); font-weight: normal; color: var(--gold); font-size: 14px; letter-spacing: 0.6px; }
.dps { background: linear-gradient(180deg, rgba(232, 200, 115, 0.09), rgba(232, 200, 115, 0.02)), var(--bg-2); border-color: rgba(201, 162, 75, 0.35); }
.dps .k { font-family: 'Fontin SmallCaps', var(--font); color: var(--muted); font-size: 13px; }
.dps .big { font-family: var(--display); font-weight: 700; color: var(--gold-2); font-size: 26px; line-height: 1.15; }
.line { display: flex; justify-content: space-between; gap: 10px; font-size: 13px; line-height: 1.55; font-family: 'Fontin', var(--font); }
.line span:first-child { color: var(--muted); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.line b { font-weight: 600; white-space: nowrap; }
.good { color: var(--good); }
.bad { color: var(--bad); }
.tiny { font-size: 11.5px; }
.pool + .pool, .res + .res { margin-top: 6px; }
.bar { position: relative; height: 6px; border-radius: 3px; background: rgba(255, 255, 255, 0.06); overflow: visible; margin-top: 2px; }
.bar > div { height: 100%; border-radius: 3px; transition: width 0.25s; }
.bar > i { position: absolute; top: -3px; bottom: -3px; width: 2px; background: rgba(255, 255, 255, 0.55); border-radius: 1px; }
.bar.life > div { background: linear-gradient(90deg, #8e2b25, #d0483d); }
.bar.es > div { background: linear-gradient(90deg, #4c86a8, #8fd1f0); }
.bar.ward > div { background: linear-gradient(90deg, #8a7a52, #d9c48a); }
.bar.mana > div { background: linear-gradient(90deg, #2c4aa0, #5f86f0); }
.bar.spirit > div { background: var(--gold-grad); }
.r-fire > div { background: linear-gradient(90deg, #8e3b1d, #e0703a); }
.r-cold > div { background: linear-gradient(90deg, #2c5c88, #6fb2e8); }
.r-light > div { background: linear-gradient(90deg, #8c7a1e, #ecd456); }
.r-chaos > div { background: linear-gradient(90deg, #5a2c74, #b26ad8); }
.over { color: var(--gold-2); font-size: 11.5px; }
.str { color: #e0866f !important; }
.dex { color: #8fd18a !important; }
.int { color: #7fa4f0 !important; }
</style>
