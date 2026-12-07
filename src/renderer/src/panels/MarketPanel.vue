<script setup lang="ts">
// Economía: precios de poe.ninja de todas las categorías del mercado de PoE2 (intercambio de moneda y
// únicos en trade), con la gráfica de los últimos 7 días, la variación y el volumen.
import { computed, onMounted, ref, watch } from 'vue'
import { ExternalLink, RefreshCw, Search, TriangleAlert } from 'lucide-vue-next'
import { api } from '../store'
import { currentLeague, getLeagues } from '../tradeData'
import { MARKET_CATEGORIES, type MarketCategory, type MarketOverview, type MarketRow } from '../../../shared/market'
import { tr } from '../../../shared/i18n'

const LS = { cat: 'market.category', unit: 'market.unit', thin: 'market.hideThin' }
type Unit = 'auto' | 'divine' | 'exalted' | 'chaos'
const UNITS: { id: Unit; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'divine', label: tr('Divinas') },
  { id: 'exalted', label: tr('Exaltadas') },
  { id: 'chaos', label: tr('Caos') },
]
/** Con menos anuncios que esto, el precio de un único no es fiable. */
const THIN = 5

const leagues = ref<{ id: string; text: string }[]>([])
const league = ref('')
const catType = ref(localStorage.getItem(LS.cat) ?? 'Currency')
const unit = ref<Unit>((localStorage.getItem(LS.unit) as Unit) ?? 'auto')
const hideThin = ref(localStorage.getItem(LS.thin) !== '0')
const query = ref('')
type SortKey = 'value' | 'change' | 'volume' | 'name'
const sort = ref<{ key: SortKey; dir: 1 | -1 }>({ key: 'value', dir: -1 })
const data = ref<MarketOverview | null>(null)
const loading = ref(false)
const error = ref('')
const open = ref<string | null>(null)

watch(catType, (v) => localStorage.setItem(LS.cat, v))
watch(unit, (v) => localStorage.setItem(LS.unit, v))
watch(hideThin, (v) => localStorage.setItem(LS.thin, v ? '1' : '0'))

const cat = computed<MarketCategory>(() => MARKET_CATEGORIES.find((c) => c.type === catType.value) ?? MARKET_CATEGORIES[0])
const groups = computed(() => {
  const out: { name: string; cats: MarketCategory[] }[] = []
  for (const c of MARKET_CATEGORIES) {
    let g = out.find((x) => x.name === c.group)
    if (!g) out.push((g = { name: c.group, cats: [] }))
    g.cats.push(c)
  }
  return out
})

let seq = 0
async function load(force = false) {
  if (!league.value) return
  const my = ++seq
  loading.value = true
  error.value = ''
  open.value = null
  try {
    const d = await api.market(league.value, catType.value, force)
    if (my === seq) data.value = d
  } catch (e) {
    if (my === seq) {
      data.value = null
      error.value = tr('No se pudo leer poe.ninja: {v}', { v: e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e) })
    }
  } finally {
    if (my === seq) loading.value = false
  }
}
watch([catType, league], () => load())

onMounted(async () => {
  league.value = await currentLeague().catch(() => 'Standard')
  getLeagues()
    .then((l) => (leagues.value = l))
    .catch(() => {})
})

// ---------------------------------------------------------------- unidades
const rates = computed(() => data.value?.rates ?? { exalted: 0, chaos: 0 })
const icons = computed(() => data.value?.currencyIcons ?? {})
/** Pasa un valor en divinas a la unidad elegida. */
function inUnit(div: number): { v: number; u: Exclude<Unit, 'auto'> } {
  let u: Exclude<Unit, 'auto'> = unit.value === 'auto' ? (div >= 1 || !rates.value.exalted ? 'divine' : 'exalted') : unit.value
  if (u === 'exalted' && !rates.value.exalted) u = 'divine'
  if (u === 'chaos' && !rates.value.chaos) u = 'divine'
  const v = u === 'divine' ? div : div * rates.value[u]
  return { v, u }
}
function nf(v: number) {
  const a = Math.abs(v)
  const d = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : a >= 0.01 ? 3 : 4
  return v.toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: a >= 100 ? 0 : Math.min(d, 1) })
}
const pct = (v: number) => `${v > 0 ? '+' : ''}${v.toLocaleString('es-ES', { maximumFractionDigits: Math.abs(v) >= 10 ? 0 : 1 })} %`
const UNIT_NAME: Record<string, string> = { divine: tr('divinas'), exalted: tr('exaltadas'), chaos: tr('caos') }

/** "Más popular": cuántas unidades del objeto se dan por una de la moneda con más volumen (o al revés si vale más). */
function popular(r: MarketRow) {
  const p = r.popular
  if (!p || !p.rate) return null
  return p.rate >= 1 ? { left: nf(p.rate), right: '1', icon: icons.value[p.currency] } : { left: '1', right: nf(1 / p.rate), icon: icons.value[p.currency] }
}

// ---------------------------------------------------------------- filas
const isStash = computed(() => cat.value.source === 'stash')
const thinCount = computed(() => (isStash.value ? (data.value?.rows ?? []).filter((r) => (r.listings ?? 0) < THIN).length : 0))
const rows = computed(() => {
  const q = query.value.trim().toLowerCase()
  let list = data.value?.rows ?? []
  if (isStash.value && hideThin.value) list = list.filter((r) => (r.listings ?? 0) >= THIN)
  if (q) list = list.filter((r) => r.name.toLowerCase().includes(q) || r.base?.toLowerCase().includes(q) || r.category?.toLowerCase().includes(q))
  const { key, dir } = sort.value
  const val = (r: MarketRow): number | string =>
    key === 'name' ? r.name : key === 'change' ? r.change : key === 'volume' ? (isStash.value ? r.listings ?? 0 : r.volume ?? 0) : r.value
  return [...list].sort((a, b) => {
    const x = val(a), y = val(b)
    return (typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number)) * dir
  })
})
function sortBy(key: SortKey) {
  sort.value = sort.value.key === key ? { key, dir: (sort.value.dir * -1) as 1 | -1 } : { key, dir: key === 'name' ? 1 : -1 }
}
const arrow = (key: SortKey) => (sort.value.key === key ? (sort.value.dir > 0 ? '▲' : '▼') : '')

// ---------------------------------------------------------------- gráficas
/** Puntos de la línea de 7 días (los días sin datos se saltan). */
function sparkPath(data: (number | null)[], w: number, h: number, pad = 2) {
  const pts = data.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] != null)
  if (pts.length < 2) return { line: '', area: '', zero: null as number | null, last: null as [number, number] | null }
  const ys = pts.map((p) => p[1])
  let lo = Math.min(0, ...ys), hi = Math.max(0, ...ys)
  if (hi - lo < 1) { hi += 0.5; lo -= 0.5 }
  const X = (i: number) => pad + (i / (data.length - 1)) * (w - pad * 2)
  const Y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (h - pad * 2)
  const line = pts.map(([i, v], k) => `${k ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('')
  const area = `${line}L${X(pts[pts.length - 1][0]).toFixed(1)},${Y(0).toFixed(1)}L${X(pts[0][0]).toFixed(1)},${Y(0).toFixed(1)}Z`
  const lp = pts[pts.length - 1]
  return { line, area, zero: Y(0), last: [X(lp[0]), Y(lp[1])] as [number, number] }
}
const tone = (c: number) => (c > 0.5 ? 'up' : c < -0.5 ? 'down' : 'flat')

const DAYS = [tr('hace 6 d'), tr('hace 5 d'), tr('hace 4 d'), tr('hace 3 d'), tr('anteayer'), tr('ayer'), tr('hoy')]
/** Precio de cada día a partir de la variación acumulada (poe.ninja da el % respecto al primer día). */
function dailyPrices(r: MarketRow) {
  const last = r.spark[r.spark.length - 1]
  if (last == null) return []
  const base = r.value / (1 + last / 100)
  return r.spark.map((v, i) => ({ day: DAYS[i + DAYS.length - r.spark.length] ?? '', v: v == null ? null : base * (1 + v / 100) }))
}

// ---------------------------------------------------------------- enlaces
const leagueSlug = computed(() => league.value.toLowerCase().replace(/[^a-z0-9]+/g, ''))
function ninjaUrl(r?: MarketRow) {
  const base = `https://poe.ninja/poe2/economy/${leagueSlug.value}/${cat.value.slug}`
  return r?.detailsId ? `${base}/${r.detailsId}` : base
}
const updated = computed(() => (data.value ? new Date(data.value.fetchedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : ''))
</script>

<template>
  <div class="market">
    <div class="head">
      <div>
        <h2>{{ $t('Economía') }}</h2>
        <p class="muted small">{{ $t('Precios de') }} <a href="#" @click.prevent="api.openExternal(ninjaUrl())">{{ $t('poe.ninja') }}</a> {{ $t('en la liga elegida: lo que se cambia en el mercado de intercambio y los únicos anunciados en trade.') }}</p>
      </div>
      <span class="grow" />
      <div v-if="data && rates.exalted" class="rate card">
        <img v-if="icons.divine" :src="icons.divine" alt="" />
        <span>1 =</span>
        <b>{{ nf(rates.exalted) }}</b><img v-if="icons.exalted" :src="icons.exalted" alt="" />
        <span class="sep">·</span>
        <b>{{ nf(rates.chaos) }}</b><img v-if="icons.chaos" :src="icons.chaos" alt="" />
      </div>
    </div>

    <div class="layout">
      <nav class="cats">
        <label class="lg">
          <span class="small muted">{{ $t('Liga') }}</span>
          <select v-model="league">
            <option v-if="league && !leagues.some((l) => l.id === league)" :value="league">{{ league }}</option>
            <option v-for="l in leagues" :key="l.id" :value="l.id">{{ $gm(l.text) }}</option>
          </select>
        </label>
        <template v-for="g in groups" :key="g.name">
          <div class="gname">{{ $t(g.name) }}</div>
          <button v-for="c in g.cats" :key="c.type" :class="['cat', { on: c.type === catType }]" @click="catType = c.type">{{ c.label }}</button>
        </template>
      </nav>

      <section class="main">
        <div class="tools">
          <div class="search">
            <Search />
            <input v-model="query" :placeholder="$t('Buscar en {v}…', { v: cat.label.toLowerCase() })" spellcheck="false" />
          </div>
          <div class="seg" :title="$t('Moneda en la que se muestran los precios')">
            <button v-for="u in UNITS" :key="u.id" :class="{ on: unit === u.id }" @click="unit = u.id">
              <img v-if="u.id !== 'auto' && icons[u.id]" :src="icons[u.id]" alt="" />{{ u.label }}
            </button>
          </div>
          <label v-if="isStash" class="thin small" :title="$t('Oculta los únicos con menos de {THIN} anuncios: su precio no es fiable', { THIN })">
            <input v-model="hideThin" type="checkbox" />{{ $t('Ocultar poco fiables') }}<span v-if="thinCount" class="badge">{{ thinCount }}</span>
          </label>
          <span class="grow" />
          <span v-if="updated" class="small muted">{{ updated }}</span>
          <button class="btn sm ghost" :disabled="loading" :title="$t('Volver a pedir los precios')" @click="load(true)"><RefreshCw :class="{ spin: loading }" /></button>
        </div>

        <p v-if="error" class="error">{{ error }}</p>

        <div class="tbl card">
          <div class="tr th">
            <button class="c-name" @click="sortBy('name')">{{ $t('Nombre {v}', { v: arrow('name') }) }}</button>
            <button class="c-val" @click="sortBy('value')">{{ $t('Valor {v}', { v: arrow('value') }) }}</button>
            <button class="c-spark" @click="sortBy('change')">{{ $t('Últimos 7 días {v}', { v: arrow('change') }) }}</button>
            <button class="c-vol" @click="sortBy('volume')">{{ isStash ? $t('Anuncios') : $t('Volumen/h') }} {{ arrow('volume') }}</button>
            <span v-if="!isStash" class="c-pop">{{ $t('Más popular') }}</span>
            <span v-else class="c-pop">{{ $t('Tipo') }}</span>
          </div>

          <div v-if="loading && !rows.length" class="empty muted">{{ $t('Cargando precios…') }}</div>
          <div v-else-if="!rows.length && !error" class="empty muted">
            {{ query ? $t('Nada coincide con la búsqueda.') : data?.rows.length ? $t('Todos tienen muy pocos anuncios: quita el filtro para verlos.') : $t('poe.ninja no tiene datos de esta categoría en esta liga.') }}
          </div>

          <template v-for="r in rows" :key="r.id">
            <div :class="['tr', { open: open === r.id, loading }]" @click="open = open === r.id ? null : r.id">
              <div class="c-name">
                <img :src="r.icon" class="ic" alt="" loading="lazy" />
                <div class="nm">
                  <span :class="{ uniq: isStash }">{{ $gn(r.name) }}</span>
                  <span v-if="r.base" class="base">{{ $gn(r.base) }}<template v-if="r.corrupted"> · <i class="cor">{{ $t('corrupto') }}</i></template></span>
                </div>
              </div>
              <div class="c-val">
                <b>{{ nf(inUnit(r.value).v) }}</b>
                <img v-if="icons[inUnit(r.value).u]" :src="icons[inUnit(r.value).u]" class="cur" :title="UNIT_NAME[inUnit(r.value).u]" alt="" />
              </div>
              <div class="c-spark">
                <svg v-if="sparkPath(r.spark, 96, 26).line" viewBox="0 0 96 26" :class="['spark', tone(r.change)]">
                  <path :d="sparkPath(r.spark, 96, 26).area" class="area" />
                  <path :d="sparkPath(r.spark, 96, 26).line" class="line" />
                </svg>
                <span v-else class="spark nodata" />
                <span :class="['pct', tone(r.change)]">{{ pct(r.change) }}</span>
              </div>
              <div class="c-vol">
                <template v-if="isStash">
                  <span :class="{ warn: (r.listings ?? 0) < THIN }">{{ r.listings ?? 0 }}</span>
                  <TriangleAlert v-if="(r.listings ?? 0) < THIN" class="wi" />
                </template>
                <template v-else-if="r.volume != null">{{ nf(inUnit(r.volume).v) }}<img v-if="icons[inUnit(r.volume).u]" :src="icons[inUnit(r.volume).u]" class="cur" alt="" /></template>
              </div>
              <div class="c-pop">
                <template v-if="!isStash && popular(r)">
                  {{ popular(r)!.left }} <span class="muted">⇄</span> {{ popular(r)!.right }}<img v-if="popular(r)!.icon" :src="popular(r)!.icon" class="cur" alt="" />
                </template>
                <span v-else-if="isStash" class="muted small">{{ r.category }}<template v-if="r.level"> {{ $t('· nv {level}', { level: r.level }) }}</template></span>
              </div>
            </div>

            <div v-if="open === r.id" class="detail">
              <div class="chart">
                <svg viewBox="0 0 420 120" :class="['big', tone(r.change)]">
                  <line v-if="sparkPath(r.spark, 420, 120, 10).zero != null" x1="0" x2="420" :y1="sparkPath(r.spark, 420, 120, 10).zero!" :y2="sparkPath(r.spark, 420, 120, 10).zero!" class="zero" />
                  <path :d="sparkPath(r.spark, 420, 120, 10).area" class="area" />
                  <path :d="sparkPath(r.spark, 420, 120, 10).line" class="line" />
                  <circle v-if="sparkPath(r.spark, 420, 120, 10).last" :cx="sparkPath(r.spark, 420, 120, 10).last![0]" :cy="sparkPath(r.spark, 420, 120, 10).last![1]" r="3.5" class="dotc" />
                </svg>
                <div class="days">
                  <div v-for="(d, i) in dailyPrices(r)" :key="i">
                    <span class="muted">{{ d.day }}</span>
                    <b v-if="d.v != null">{{ nf(inUnit(d.v).v) }}</b><b v-else class="muted">—</b>
                  </div>
                </div>
              </div>
              <div class="info">
                <div class="vals small">
                  <span><b>{{ nf(r.value) }}</b> {{ $t('divinas') }}</span>
                  <span v-if="rates.exalted"><b>{{ nf(r.value * rates.exalted) }}</b> {{ $t('exaltadas') }}</span>
                  <span v-if="rates.chaos"><b>{{ nf(r.value * rates.chaos) }}</b> {{ $t('caos') }}</span>
                </div>
                <div v-if="r.mods?.length" class="mods">
                  <div v-for="(m, i) in r.mods" :key="i">{{ m.replace(/\[([^|\]]+\|)?([^\]]+)\]/g, '$2') }}</div>
                </div>
                <p v-if="r.flavour" class="flav">{{ r.flavour }}</p>
                <p v-if="isStash && (r.listings ?? 0) < THIN" class="small warn">{{ $t('Solo {listings} anuncio{v}: el precio puede estar muy desviado.', { listings: r.listings, v: r.listings === 1 ? '' : 's' }) }}</p>
                <button class="btn sm" @click.stop="api.openExternal(ninjaUrl(r))"><ExternalLink />{{ $t('Ver en poe.ninja') }}</button>
              </div>
            </div>
          </template>
        </div>
        <p class="small muted foot">{{ $t('Datos de poe.ninja (se actualizan cada pocos minutos; la app los guarda 10 min). La gráfica muestra la variación acumulada respecto a hace 7 días.') }}</p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.head { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 10px; }
.head h2 { margin-bottom: 2px; }
.head a { color: var(--gold-2); }
.rate { display: flex; align-items: center; gap: 5px; padding: 6px 12px; white-space: nowrap; }
.rate img { width: 22px; height: 22px; }
.rate b { font-family: var(--display); font-weight: normal; color: var(--gold-2); }
.rate .sep { color: var(--dim); margin: 0 3px; }

.layout { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 14px; align-items: start; }
.cats { position: sticky; top: 0; display: flex; flex-direction: column; gap: 1px; }
.lg { display: flex; flex-direction: column; gap: 4px; margin-bottom: 6px; }
.lg select { padding: 5px 8px; font-size: 13px; }
.gname { font-family: 'Fontin SmallCaps', var(--font); color: var(--gold); letter-spacing: 1px; font-size: 13px; margin: 10px 0 3px; padding-left: 8px; }
.cat { text-align: left; background: transparent; border: 0; border-left: 2px solid transparent; color: var(--muted); font: inherit; font-size: 13.5px; padding: 5px 10px; border-radius: 0 6px 6px 0; cursor: pointer; }
.cat:hover { color: var(--text); background: rgba(255, 255, 255, 0.03); }
.cat.on { color: var(--gold-2); border-left-color: var(--gold); background: linear-gradient(90deg, rgba(201, 162, 75, 0.14), transparent); }

.tools { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 8px; }
.search { position: relative; flex: 1 1 220px; max-width: 360px; }
.search svg { position: absolute; z-index: 1; left: 9px; top: 50%; transform: translateY(-50%); width: 15px; height: 15px; color: var(--muted); }
.search input { padding-left: 30px; }
.seg { display: inline-flex; border: 1px solid var(--line-2); border-radius: 8px; overflow: hidden; }
.seg button { display: inline-flex; align-items: center; gap: 4px; background: var(--bg-1); border: 0; border-right: 1px solid var(--line); color: var(--muted); font: inherit; font-size: 12.5px; padding: 5px 10px; cursor: pointer; }
.seg button:last-child { border-right: 0; }
.seg button.on { background: var(--bg-4); color: var(--gold-2); }
.seg img { width: 16px; height: 16px; }
.thin { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); cursor: pointer; }
.spin { animation: spin 0.9s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.tbl { padding: 0; overflow: clip; }
.tr { display: grid; grid-template-columns: minmax(200px, 2.4fr) 120px 170px 110px minmax(130px, 1.2fr); align-items: center; gap: 10px; padding: 5px 12px; border-bottom: 1px solid var(--line); cursor: pointer; }
.tr:not(.th):hover { background: rgba(255, 255, 255, 0.025); }
.tr.open { background: rgba(201, 162, 75, 0.06); }
.tr.loading { opacity: 0.55; }
.th { cursor: default; position: sticky; top: 0; z-index: 1; background: var(--bg-2); padding-top: 8px; padding-bottom: 8px; }
.th button, .th span { background: transparent; border: 0; padding: 0; font: inherit; text-align: left; color: var(--muted); font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.8px; font-weight: 600; cursor: pointer; }
.th span { cursor: default; }
.th .c-val, .th .c-vol { text-align: right; }
.c-name { display: flex; align-items: center; gap: 10px; min-width: 0; }
.ic { width: 32px; height: 32px; object-fit: contain; flex: none; }
.nm { display: flex; flex-direction: column; min-width: 0; }
.nm > span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.uniq { color: var(--unique); }
.base { color: var(--muted); font-size: 12px; }
.cor { color: var(--bad); font-style: normal; }
.c-val, .c-vol { display: flex; align-items: center; justify-content: flex-end; gap: 4px; font-variant-numeric: tabular-nums; }
.c-val b { font-family: var(--display); font-weight: normal; font-size: 15px; color: var(--gold-3); }
.cur { width: 20px; height: 20px; object-fit: contain; }
.c-spark { display: flex; align-items: center; gap: 8px; }
.spark { width: 96px; height: 26px; flex: none; }
.spark.nodata { display: inline-block; border-bottom: 1px dashed var(--line-2); height: 13px; }
.pct { font-size: 12.5px; font-variant-numeric: tabular-nums; min-width: 52px; }
.up { --c: var(--good); }
.down { --c: var(--bad); }
.flat { --c: var(--muted); }
.pct.up, .pct.down, .pct.flat { color: var(--c); }
svg .line { fill: none; stroke: var(--c); stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
svg .area { fill: var(--c); opacity: 0.12; stroke: none; }
svg .zero { stroke: var(--line-2); stroke-dasharray: 3 3; }
svg .dotc { fill: var(--c); }
.c-pop { display: flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; font-size: 13px; min-width: 0; }
.warn { color: #e0a85f; }
.wi { width: 13px; height: 13px; color: #e0a85f; }
.empty { padding: 26px; text-align: center; }

.detail { display: grid; grid-template-columns: minmax(280px, 440px) minmax(0, 1fr); gap: 18px; padding: 12px 16px 14px 54px; border-bottom: 1px solid var(--line); background: rgba(0, 0, 0, 0.18); }
.big { width: 100%; height: auto; display: block; }
.days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; margin-top: 4px; }
.days > div { display: flex; flex-direction: column; align-items: center; font-size: 11px; }
.days b { font-weight: normal; font-size: 12px; font-variant-numeric: tabular-nums; }
.info { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; min-width: 0; }
.vals { display: flex; gap: 14px; flex-wrap: wrap; color: var(--muted); }
.vals b { color: var(--text); font-weight: 600; }
.mods { color: var(--magic); font-family: 'Fontin', var(--font); font-size: 13px; line-height: 1.45; }
.flav { margin: 0; color: #af6025; font-style: italic; font-size: 12.5px; white-space: pre-line; opacity: 0.85; }
.foot { margin-top: 8px; }

@media (max-width: 1100px) {
  .tr { grid-template-columns: minmax(160px, 2fr) 100px 150px 90px; }
  .c-pop { display: none; }
}
@media (max-width: 860px) {
  .layout { grid-template-columns: 1fr; }
  .cats { position: static; flex-direction: row; flex-wrap: wrap; gap: 4px; }
  .gname { display: none; }
  .lg { width: 100%; }
  .cat { border: 1px solid var(--line-2); border-radius: 999px; padding: 3px 10px; font-size: 12.5px; }
  .cat.on { border-color: var(--gold); }
  .detail { grid-template-columns: 1fr; padding-left: 16px; }
}
</style>
