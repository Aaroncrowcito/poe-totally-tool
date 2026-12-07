<script setup lang="ts">
// Balance: valor de lo que tienes en pestañas públicas, buscado en trade por tu nombre de cuenta.
// Moneda y similares con poe.ninja; únicos, raros y el resto con objetos parecidos en trade (a petición).
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { api } from '../store'
import { currentLeague } from '../tradeData'
import {
  fmtEx,
  normalizeAccount,
  profitPerHour,
  summarise,
  tabKind,
  TAB_KIND_LABEL,
  totalOf,
  type TabKind,
  validAccount,
  type Snapshot,
  type ValuedItem,
} from '../../../shared/economy'
import {
  addSnapshot,
  applyValues,
  clearHistory,
  saveAccount,
  savedAccount,
  savedScan,
  savedSnapshots,
  scanAccount,
  valueWithTrade,
  type Scan,
} from '../economy'
import { tr } from '../../../shared/i18n'

const account = ref('')
const league = ref('')
const prices = shallowRef<Record<string, number>>({})
const scan = shallowRef<Scan | null>(null)
const items = ref<ValuedItem[]>([])
const snaps = shallowRef<Snapshot[]>([])
const busy = ref('')
const error = ref('')
const tabFilter = ref<string | null>(null)
const showHelp = ref(false)
/** Cola de "valorar con trade" en marcha. */
const valuing = ref<{ done: number; total: number } | null>(null)
let stopValuing = false
const pending = ref(new Set<string>())

const divine = computed(() => prices.value['Divine Orb'] ?? 0)

// ---------- tipo de cada pestaña (con su icono oficial del juego) ----------
const STASH_ICONS = import.meta.glob<string>('../assets/stash/*.png', { eager: true, import: 'default' })
const stashIcon = (k: TabKind) => STASH_ICONS[`../assets/stash/${k}.png`]
const categories = shallowRef<Record<string, string>>({})
const kinds = computed(() => {
  const by = new Map<string, ValuedItem[]>()
  for (const i of items.value) by.set(i.tab, [...(by.get(i.tab) ?? []), i])
  return new Map([...by].map(([t, list]) => [t, tabKind(list, categories.value)]))
})
const kindOf = (tab: string): TabKind => kinds.value.get(tab) ?? 'premium'

// ---------- pestañas elegidas ----------
// Tras leer la cuenta se ven todas tus pestañas públicas; solo cuentan (totales, historial y "Valorar") las marcadas.
// Se guardan las desmarcadas, así una pestaña nueva entra marcada.
const hiddenKey = () => `economy.hiddenTabs.${league.value}`
const hiddenTabs = ref(new Set<string>())
const allTabs = computed(() => summarise(items.value).tabs)
const included = computed(() => items.value.filter((i) => !hiddenTabs.value.has(i.tab)))
function setHidden(next: Set<string>) {
  hiddenTabs.value = next
  localStorage.setItem(hiddenKey(), JSON.stringify([...next]))
  if (tabFilter.value && next.has(tabFilter.value)) tabFilter.value = null
}
function toggleTab(tab: string) {
  const next = new Set(hiddenTabs.value)
  if (next.has(tab)) next.delete(tab)
  else next.add(tab)
  setHidden(next)
}
const selectAll = (on: boolean) => setHidden(on ? new Set() : new Set(allTabs.value.map((t) => t.tab)))
watch(league, () => {
  try {
    hiddenTabs.value = new Set(JSON.parse(localStorage.getItem(hiddenKey()) ?? '[]') as string[])
  } catch {
    hiddenTabs.value = new Set()
  }
})
const tabsOpen = ref(false)

const summary = computed(() => summarise(included.value))
/** El historial guarda el total de cada pestaña: se recalcula solo con las elegidas. */
const viewSnaps = computed(() =>
  hiddenTabs.value.size
    ? snaps.value.map((s) => ({ ...s, total: Object.entries(s.tabs).reduce((a, [t, v]) => a + (hiddenTabs.value.has(t) ? 0 : v), 0) }))
    : snaps.value,
)
const pph = computed(() => profitPerHour(viewSnaps.value))
const shown = computed(() =>
  included.value
    .filter((i) => !tabFilter.value || i.tab === tabFilter.value)
    .slice()
    .sort((a, b) => totalOf(b) - totalOf(a) || (a.value ? 0 : 1) - (b.value ? 0 : 1)),
)
const unpricedItems = computed(() => included.value.filter((i) => !i.value))
const lastAt = computed(() => (scan.value ? new Date(scan.value.at).toLocaleString() : ''))

const clean = (e: unknown) => String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

function div(ex: number) {
  return divine.value ? ex / divine.value : 0
}
function both(ex: number) {
  return divine.value && Math.abs(ex) >= divine.value ? `${fmtEx(div(ex))} div` : `${fmtEx(ex)} ex`
}

async function loadPrices() {
  try {
    prices.value = await api.pob.prices(league.value)
    api
      .marketCategories(league.value)
      .then((c) => (categories.value = c))
      .catch(() => {})
  } catch (e) {
    error.value = tr('No se pudieron leer los precios de poe.ninja: {v}', { v: clean(e) })
  }
}

onMounted(async () => {
  account.value = savedAccount()
  league.value = await currentLeague()
  scan.value = savedScan(league.value)
  snaps.value = savedSnapshots(league.value)
  await loadPrices()
  if (scan.value) items.value = applyValues(scan.value.items, prices.value)
})

async function refresh() {
  error.value = ''
  const acc = normalizeAccount(account.value)
  if (!validAccount(acc)) {
    error.value = tr('Escribe tu cuenta como Nombre#1234 (con el # y los 4 números).')
    return
  }
  account.value = acc
  saveAccount(acc)
  busy.value = 'Empezando…'
  try {
    await loadPrices()
    const known = new Set(allTabs.value.map((t) => t.tab))
    scan.value = await scanAccount(acc, league.value, (m) => (busy.value = m))
    items.value = applyValues(scan.value.items, prices.value)
    // Si aparecen pestañas que no conocías, se abre la lista para que elijas cuáles valorar.
    if (allTabs.value.length > 1 && allTabs.value.some((t) => !known.has(t.tab))) tabsOpen.value = true
    if (items.value.length) snaps.value = addSnapshot(league.value, items.value, divine.value)
  } catch (e) {
    error.value = clean(e)
  } finally {
    busy.value = ''
  }
}

async function valueOne(i: ValuedItem) {
  pending.value.add(i.id)
  try {
    const v = await valueWithTrade(i, league.value, account.value, prices.value)
    items.value = items.value.map((x) => (x.id === i.id ? { ...x, value: v } : x))
  } catch (e) {
    error.value = clean(e)
    if (valuing.value) throw e
  } finally {
    pending.value.delete(i.id)
  }
}

async function valueAll() {
  const list = unpricedItems.value
  if (!list.length) return
  error.value = ''
  stopValuing = false
  valuing.value = { done: 0, total: list.length }
  try {
    for (const i of list) {
      if (stopValuing) break
      await valueOne(i)
      valuing.value = { done: valuing.value.done + 1, total: list.length }
    }
    snaps.value = addSnapshot(league.value, items.value, divine.value)
  } catch (e) {
    error.value = clean(e)
  } finally {
    valuing.value = null
  }
}

function resetHistory() {
  clearHistory(league.value)
  snaps.value = []
}

/** Minutos aproximados para valorar N objetos con trade (≈ 30 búsquedas cada 5 min). */
const etaMin = computed(() => Math.max(1, Math.ceil((unpricedItems.value.length * 10) / 60)))

// Gráfica del historial (SVG simple).
const chart = computed(() => {
  const s = viewSnaps.value
  if (s.length < 2) return null
  const W = 600, H = 90
  const t0 = s[0].at, t1 = s[s.length - 1].at
  const vals = s.map((x) => x.total)
  const lo = Math.min(...vals), hi = Math.max(...vals)
  const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * W
  const y = (v: number) => H - 6 - ((v - lo) / Math.max(1e-9, hi - lo)) * (H - 12)
  const pts = s.map((p) => `${x(p.at).toFixed(1)},${y(p.total).toFixed(1)}`)
  return { W, H, line: pts.join(' '), area: `0,${H} ${pts.join(' ')} ${W},${H}`, lo, hi }
})

// Tooltip: el objeto con sus mods y los anuncios de los que sale el precio.
const hover = shallowRef<ValuedItem | null>(null)
const tipPos = ref({ x: 0, y: 0 })
const tipEl = ref<HTMLElement | null>(null)
function onMove(e: MouseEvent, i: ValuedItem) {
  hover.value = items.value.find((x) => x.id === i.id) ?? i
  const pad = 16
  const w = tipEl.value?.offsetWidth ?? 420
  const h = tipEl.value?.offsetHeight ?? 300
  let x = e.clientX + pad
  let y = e.clientY + pad
  if (x + w > window.innerWidth - 8) x = Math.max(8, e.clientX - w - pad)
  if (y + h > window.innerHeight - 8) y = Math.max(8, window.innerHeight - h - 8)
  tipPos.value = { x, y }
}
const fmtPrice = (p?: { amount: number; currency: string }) => (p ? `${+p.amount.toFixed(2)} ${p.currency}` : tr('sin precio'))
/** Qué se ha buscado para valorar el objeto, en palabras. */
function criteria(i: ValuedItem): string {
  if (i.rarity === 'Unique') return tr('Mismo único ({v}), {v2}.', { v: i.name || i.baseType, v2: i.corrupted ? tr('corrupto') : tr('sin corromper') })
  if (i.rarity === 'Rare') {
    const n = i.mods.length
    const need = n >= 3 ? n - 1 : n
    return n ? tr('Misma base ({baseType}) con al menos {need} de sus {n} mods y ≥85 % de su valor.', { baseType: i.baseType, need, n }) : `Misma base (${i.baseType}).`
  }
  return `Mismo objeto (${i.typeLine}${i.level ? `, nivel ${i.level}` : ''}${i.tier ? `, T${i.tier}` : ''}).`
}

const srcLabel: Record<string, string> = { ninja: 'poe.ninja', trade: 'trade', none: tr('sin parecidos') }
</script>

<template>
  <div>
    <h2>{{ $t('Balance') }}</h2>
    <p class="muted">
      {{ $t('Valor de lo que tienes en') }} <b>{{ $t('pestañas públicas') }}</b>{{ $t('. PoE2 no deja leer el alijo a herramientas externas, así que la app busca en trade los objetos de tu cuenta y los valora: moneda, runas, augurios… con poe.ninja, y únicos y raros con anuncios parecidos.') }}
    </p>

    <div class="card setup">
      <div class="row wrap">
        <label class="small muted">{{ $t('Cuenta') }}</label>
        <input v-model="account" class="grow" :placeholder="$t('Nombre#1234')" spellcheck="false" @keydown.enter="refresh" />
        <button class="btn primary" :disabled="!!busy || !!valuing" @click="refresh">{{ busy ? $t('Actualizando…') : $t('Actualizar') }}</button>
      </div>
      <div class="row wrap small muted">
        <span>{{ $t('Liga: {league}', { league }) }}</span>
        <span v-if="lastAt">{{ $t('· Última lectura: {lastAt}', { lastAt }) }}</span>
        <a href="#" @click.prevent="showHelp = !showHelp">{{ showHelp ? $t('Ocultar ayuda') : $t('¿Cómo funciona?') }}</a>
      </div>
      <ul v-if="showHelp" class="small help">
        <li>{{ $t('Pon lo que quieras valorar en una') }} <b>{{ $t('pestaña premium pública') }}</b> {{ $t('con cualquier precio (por ejemplo, 1 mirror para que nadie te lo compre). El precio que pongas no se usa.') }}</li>
        <li>{{ $t('Trade tarda unos minutos en ver los cambios de tus pestañas. Si acabas de mover algo, espera un poco antes de actualizar.') }}</li>
        <li>{{ $t('Lo que no esté en una pestaña pública no se ve. Aunque pidas 1 mirror, el objeto está anunciado y te puede llegar algún whisper.') }}</li>
        <li>{{ $t('Únicos y raros se valoran con') }} <b>{{ $t('Valorar') }}</b>{{ $t(': busca objetos parecidos de otros jugadores y toma la mediana de los 5 más baratos. GGG permite unas 30 búsquedas cada 5 minutos, por eso va a petición.') }}</li>
      </ul>
      <p v-if="busy" class="small progress">{{ busy }}</p>
      <p v-if="error" class="error small">{{ error }}</p>
    </div>

    <template v-if="scan">
      <p v-if="!items.length" class="muted">
        {{ $t('No hay nada tuyo a la venta en {league}. Pon objetos en una pestaña premium pública con precio y vuelve a actualizar dentro de unos minutos.', { league }) }}
      </p>

      <template v-else>
        <div class="stats">
          <div class="stat card">
            <span class="lbl">{{ $t('Valor total') }}</span>
            <b class="big">{{ fmtEx(summary.total) }} <small>{{ $t('ex') }}</small></b>
            <span v-if="divine" class="muted small">{{ $t('≈ {v} divine', { v: fmtEx(div(summary.total)) }) }}</span>
          </div>
          <div class="stat card">
            <span class="lbl">{{ $t('Ganancia por hora') }}</span>
            <b :class="['big', pph != null && (pph >= 0 ? 'up' : 'down')]">{{ pph == null ? '—' : `${pph >= 0 ? '+' : ''}${both(pph)}` }}</b>
            <span class="muted small">{{ $t('{length} instantáneas (últimas 24 h)', { length: snaps.length }) }}</span>
          </div>
          <div class="stat card">
            <span class="lbl">{{ $t('Objetos') }}</span>
            <b class="big">{{ included.length }}</b>
            <span class="muted small">{{ summary.unpriced ? $t('{unpriced} sin precio', { unpriced: summary.unpriced }) : $t('todos con precio') }}</span>
          </div>
        </div>

        <p v-if="scan.incomplete" class="small warn">
          {{ $t('Tienes más objetos de los que trade deja ver por categoría (100): puede que falten algunos.') }}
        </p>

        <div v-if="chart" class="card chart">
          <div class="row between small muted">
            <span>{{ $t('Historial · {v} – {v2}', { v: both(chart.lo), v2: both(chart.hi) }) }}</span>
            <a href="#" @click.prevent="resetHistory">{{ $t('Borrar historial') }}</a>
          </div>
          <svg :viewBox="`0 0 ${chart.W} ${chart.H}`" preserveAspectRatio="none">
            <polygon :points="chart.area" class="area" />
            <polyline :points="chart.line" class="line" />
          </svg>
        </div>

        <div class="card picker">
          <div class="row wrap">
            <b class="ptitle">{{ $t('Pestañas a valorar') }}</b>
            <span class="small muted">{{ allTabs.length - hiddenTabs.size }} {{ $t('de') }} {{ allTabs.length }}<template v-if="hiddenTabs.size"> {{ $t('· {v} objetos fuera', { v: items.length - included.length }) }}</template></span>
            <span class="grow" />
            <template v-if="tabsOpen">
              <a href="#" class="small" @click.prevent="selectAll(true)">{{ $t('Todas') }}</a>
              <a href="#" class="small" @click.prevent="selectAll(false)">{{ $t('Ninguna') }}</a>
            </template>
            <button class="btn sm ghost" @click="tabsOpen = !tabsOpen">{{ tabsOpen ? $t('Listo') : $t('Elegir') }}</button>
          </div>
          <div v-if="tabsOpen" class="pick-list">
            <label v-for="t in allTabs" :key="t.tab" :class="['pick', { off: hiddenTabs.has(t.tab) }]">
              <input type="checkbox" :checked="!hiddenTabs.has(t.tab)" @change="toggleTab(t.tab)" />
              <span class="pn"><img :src="stashIcon(kindOf(t.tab))" class="si" :title="TAB_KIND_LABEL[kindOf(t.tab)]" alt="" />{{ t.tab }}</span>
              <span class="small muted">{{ t.items }} {{ $t('obj.') }}<template v-if="t.unpriced"> {{ $t('· {unpriced} sin precio', { unpriced: t.unpriced }) }}</template></span>
              <span class="pv small">{{ t.total ? both(t.total) : '—' }}</span>
            </label>
            <p class="small muted pnote">{{ $t('Solo las marcadas cuentan en el total, el historial y «Valorar todos». Las pestañas nuevas entran marcadas.') }}</p>
          </div>
        </div>

        <div class="tabs">
          <button :class="['tab', { on: !tabFilter }]" @click="tabFilter = null">{{ $t('Todas') }} <span>{{ both(summary.total) }}</span></button>
          <button v-for="t in summary.tabs" :key="t.tab" :class="['tab', { on: tabFilter === t.tab }]" :title="TAB_KIND_LABEL[kindOf(t.tab)]" @click="tabFilter = t.tab">
            <img :src="stashIcon(kindOf(t.tab))" class="si" alt="" />{{ t.tab }} <span>{{ both(t.total) }}</span>
          </button>
        </div>

        <div v-if="unpricedItems.length" class="row wrap valbar">
          <template v-if="valuing">
            <span class="small">{{ $t('Valorando con trade… {done}/{total}', { done: valuing.done, total: valuing.total }) }}</span>
            <button class="btn sm ghost" @click="stopValuing = true">{{ $t('Parar') }}</button>
          </template>
          <template v-else>
            <span class="small muted">{{ $t('{length} objetos sin precio de poe.ninja.', { length: unpricedItems.length }) }}</span>
            <button class="btn sm" :disabled="!!busy" @click="valueAll">{{ $t('Valorar todos con trade (~{etaMin} min)', { etaMin }) }}</button>
          </template>
        </div>

        <table class="list">
          <thead>
            <tr><th></th><th>{{ $t('Objeto') }}</th><th class="num">{{ $t('Cant.') }}</th><th class="num">{{ $t('Unidad') }}</th><th class="num">{{ $t('Total') }}</th><th>{{ $t('Fuente') }}</th></tr>
          </thead>
          <tbody>
            <tr v-for="i in shown" :key="i.id" @mousemove="onMove($event, i)" @mouseleave="hover = null">
              <td class="ic"><img v-if="i.icon" :src="i.icon" alt="" loading="lazy" /></td>
              <td>
                <span :class="['nm', `r-${i.rarity}`]">{{ i.name ? `${i.name} ` : '' }}{{ $gn(i.typeLine) }}</span>
                <span v-if="i.level" class="muted small"> {{ $t('· nivel {level}', { level: i.level }) }}</span>
                <span v-if="i.tier" class="muted small"> · T{{ i.tier }}</span>
                <span v-if="i.corrupted" class="bad small"> {{ $t('· corrupto') }}</span>
                <span class="muted small"> · {{ i.tab }}</span>
              </td>
              <td class="num">{{ i.stack > 1 ? i.stack : '' }}</td>
              <td class="num">{{ i.value?.unit ? both(i.value.unit) : '—' }}</td>
              <td class="num"><b>{{ i.value?.unit ? both(totalOf(i)) : '—' }}</b></td>
              <td class="src">
                <template v-if="i.value && i.value.source !== 'ninja'">
                  <span class="muted small">{{ srcLabel[i.value.source] }}</span>
                  <span v-if="i.value.source === 'trade' && (i.value.samples ?? 0) < 3" class="few small">· {{ i.value.samples === 1 ? $t('solo 1 parecido') : $t('solo {n} parecidos', { n: i.value.samples }) }}</span>
                  <button class="btn sm ghost" :disabled="pending.has(i.id) || !!valuing" :title="$t('Volver a buscar parecidos')" @click="valueOne(i)">↻</button>
                </template>
                <span v-else-if="i.value" class="muted small">{{ $t('poe.ninja') }}</span>
                <button v-else class="btn sm" :disabled="pending.has(i.id) || !!valuing" @click="valueOne(i)">
                  {{ pending.has(i.id) ? '…' : $t('Valorar') }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </template>
    </template>

    <Teleport to="body">
      <div v-if="hover" ref="tipEl" class="eco-tip" :style="{ left: `${tipPos.x}px`, top: `${tipPos.y}px` }">
        <div :class="['tip-head', `r-${hover.rarity}`]">
          <div v-if="hover.name" class="tip-name">{{ $gn(hover.name) }}</div>
          <div class="tip-name">{{ $gn(hover.typeLine) }}</div>
        </div>
        <div class="tip-body">
          <div class="tip-meta">
            <span v-if="hover.ilvl">{{ $t('Nivel de objeto {ilvl}', { ilvl: hover.ilvl }) }}</span>
            <span v-if="hover.stack > 1">{{ $t('Pila: {stack}', { stack: hover.stack }) }}</span>
            <span v-if="hover.level">{{ $t('Nivel {level}', { level: hover.level }) }}</span>
            <span v-if="hover.tier">{{ $t('Tier {tier}', { tier: hover.tier }) }}</span>
          </div>
          <div v-if="hover.lines?.length" class="tip-mods">
            <div v-for="(l, k) in hover.lines" :key="k" :class="['mod', l.kind]">{{ $gm(l.text) }}</div>
          </div>
          <div v-if="hover.corrupted" class="mod corrupted">{{ $t('Corrupto') }}</div>
          <div class="tip-listed">{{ $t('En tu pestaña «{tab}» a {v} (no se usa para valorar)', { tab: hover.tab, v: fmtPrice(hover.listed) }) }}</div>
        </div>

        <div class="tip-val">
          <template v-if="!hover.value">
            <p>{{ $t('Sin valorar todavía: pulsa') }} <b>{{ $t('Valorar') }}</b> {{ $t('para buscar parecidos en trade.') }}</p>
          </template>
          <template v-else-if="hover.value.source === 'ninja'">
            <p>{{ $t('poe.ninja:') }} <b>{{ both(hover.value.unit) }}</b> {{ $t('por unidad') }}<span v-if="hover.stack > 1"> × {{ hover.stack }} = <b>{{ both(totalOf(hover)) }}</b></span>.</p>
          </template>
          <template v-else>
            <p class="small muted">{{ $t('Búsqueda: {v} Sin contar los tuyos.', { v: criteria(hover) }) }}</p>
            <p v-if="!hover.value.comparables">{{ $t('Valoración antigua: pulsa ↻ para volver a buscar y ver los parecidos.') }}</p>
            <template v-else>
              <p>
                {{ hover.value.found ?? 0 }} {{ $t('resultados en trade') }}<span v-if="(hover.value.found ?? 0) > 10"> {{ $t('(se ven los 10 más baratos)') }}</span>.
                <template v-if="hover.value.source === 'trade'"> {{ $t('Precio = mediana de los marcados ✓:') }} <b>{{ both(hover.value.unit) }}</b>.</template>
                <template v-else> {{ $t('Ninguno de otros jugadores tiene precio: sin valor.') }}</template>
                <span v-if="hover.value.source === 'trade' && (hover.value.samples ?? 0) < 3" class="few-tip"> {{ $t('Hay muy pocos parecidos de otros jugadores: tómalo como orientativo.') }}</span>
              </p>
              <table class="comps">
                <tr v-for="c in hover.value.comparables" :key="c.id" :class="{ used: c.used, own: c.own }">
                  <td class="ok-col">{{ c.used ? '✓' : '' }}</td>
                  <td class="num">{{ fmtPrice(c.price) }}<div v-if="c.ex != null && c.price?.currency !== 'exalted'" class="muted">≈ {{ both(c.ex) }}</div></td>
                  <td>
                    <span v-if="hover.mods.length">{{ $t('{matched}/{length} mods', { matched: c.matched, length: hover.mods.length }) }}</span>
                    <span class="muted"> {{ $t('· nv {ilvl}', { ilvl: c.ilvl }) }}</span>
                    <span v-if="c.corrupted" class="bad"> {{ $t('· corrupto') }}</span>
                    <span v-if="c.same" class="tag">{{ $t('este mismo') }}</span>
                    <span v-else-if="c.own" class="tag">{{ $t('tuyo') }}</span>
                    <div class="cl">{{ c.lines.filter((l) => l.kind !== 'implicit').map((l) => $gm(l.text)).join(' · ') }}</div>
                  </td>
                </tr>
              </table>
            </template>
          </template>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style>
/* Tooltip (fuera del panel, con Teleport): estilo de tooltip de objeto de PoE. */
.eco-tip { position: fixed; z-index: 1000; width: 460px; max-height: calc(100vh - 16px); max-width: calc(100vw - 16px); pointer-events: none; background: rgba(10, 8, 6, 0.97); border: 1px solid rgba(201, 162, 75, 0.55); border-radius: 6px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6); font-size: 12.5px; overflow: hidden; }
.eco-tip .tip-head { text-align: center; padding: 6px 10px; background: linear-gradient(180deg, rgba(255, 255, 255, 0.06), rgba(255, 255, 255, 0)); border-bottom: 1px solid rgba(201, 162, 75, 0.35); }
.eco-tip .tip-name { font-family: var(--font-title, inherit); font-size: 15px; line-height: 1.25; }
.eco-tip .r-Unique { color: #d98b3a; } .eco-tip .r-Rare { color: #e6d36a; } .eco-tip .r-Magic { color: #8888ff; }
.eco-tip .r-Gem { color: #3eb6a4; } .eco-tip .r-Currency, .eco-tip .r-Normal, .eco-tip .r-Other { color: #c9b98a; }
.eco-tip .tip-body { padding: 6px 12px 8px; text-align: center; }
.eco-tip .tip-meta { display: flex; justify-content: center; gap: 10px; color: #8f8f8f; }
.eco-tip .tip-mods { margin-top: 6px; padding-top: 6px; border-top: 1px solid rgba(201, 162, 75, 0.2); }
.eco-tip .mod { color: #8888ff; line-height: 1.4; }
.eco-tip .mod.implicit, .eco-tip .mod.rune, .eco-tip .mod.enchant { color: #b4b4ff; }
.eco-tip .mod.fractured { color: #a29162; }
.eco-tip .mod.desecrated { color: #c56a6a; }
.eco-tip .mod.corrupted { color: #d20000; margin-top: 4px; }
.eco-tip .tip-listed { margin-top: 6px; color: #8f8f8f; font-size: 11.5px; }
.eco-tip .tip-val { border-top: 1px solid rgba(201, 162, 75, 0.35); padding: 8px 12px; color: var(--text); }
.eco-tip .tip-val p { margin: 0 0 6px; }
.eco-tip .comps { width: 100%; border-collapse: collapse; font-size: 11.5px; }
.eco-tip .comps td { padding: 3px 4px; border-top: 1px solid rgba(255, 255, 255, 0.05); vertical-align: top; }
.eco-tip .comps .num { text-align: right; white-space: nowrap; width: 1%; }
.eco-tip .comps .ok-col { width: 12px; color: var(--good); }
.eco-tip .comps tr:not(.used) { opacity: 0.6; }
.eco-tip .comps tr.own { opacity: 0.45; }
.eco-tip .comps .cl { color: #8888ff; opacity: 0.85; display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
.eco-tip .tag { margin-left: 6px; padding: 0 5px; border-radius: 4px; background: rgba(201, 162, 75, 0.2); color: var(--gold-2); }
.eco-tip .bad { color: var(--bad); }
.eco-tip .few-tip { color: #e0a85f; }
.eco-tip .muted { color: var(--muted); }
</style>

<style scoped>
.setup { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
.help { margin: 0; padding-left: 18px; color: var(--muted); display: flex; flex-direction: column; gap: 4px; }
.progress { color: var(--gold-2); margin: 0; }
.between { display: flex; justify-content: space-between; align-items: center; }
a { color: var(--gold); }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 12px; }
.stat { display: flex; flex-direction: column; gap: 2px; }
.lbl { font-size: 12px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
.big { font-size: 24px; color: var(--gold-2); }
.big small { font-size: 13px; color: var(--muted); }
.big.up { color: var(--good); }
.big.down { color: var(--bad); }
.warn { border-left: 2px solid var(--gold); padding-left: 8px; color: var(--muted); }
.chart { margin-top: 10px; }
.chart svg { width: 100%; height: 90px; display: block; margin-top: 6px; }
.chart .line { fill: none; stroke: var(--gold-2); stroke-width: 1.6; vector-effect: non-scaling-stroke; }
.chart .area { fill: rgba(201, 162, 75, 0.12); }
.tabs { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0 8px; }
.tab { font: inherit; font-size: 12.5px; color: var(--text); background: var(--bg-3); border: 1px solid rgba(201, 162, 75, 0.25); border-radius: 999px; padding: 4px 10px; cursor: pointer; }
.tab span { color: var(--muted); margin-left: 4px; }
.tab.on { border-color: var(--gold); background: rgba(201, 162, 75, 0.15); }
.valbar { margin: 4px 0 8px; }
.picker { margin-top: 10px; padding: 8px 12px; }
.ptitle { font-family: 'Fontin SmallCaps', var(--font); font-weight: normal; color: var(--gold); font-size: 14px; }
.pick-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 4px 10px; margin-top: 8px; }
.pick { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; grid-template-rows: auto auto; column-gap: 8px; align-items: center; padding: 5px 8px; border-radius: 8px; border: 1px solid var(--line); background: rgba(255, 255, 255, 0.02); cursor: pointer; }
.pick input { grid-row: span 2; }
.pick .pn { display: flex; align-items: center; gap: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.si { width: 20px; height: 20px; object-fit: contain; flex: none; }
.tab { display: inline-flex; align-items: center; gap: 5px; }
.tab .si { width: 18px; height: 18px; }
.pick .pv { grid-row: span 2; grid-column: 3; grid-row-start: 1; color: var(--gold-2); white-space: nowrap; }
.pick.off { opacity: 0.5; }
.pick:hover { border-color: var(--line-2); }
.pnote { grid-column: 1 / -1; margin: 4px 0 0; }
table.list { width: 100%; border-collapse: collapse; font-size: 13px; }
.list th { text-align: left; font-weight: 600; color: var(--muted); font-size: 12px; padding: 4px 6px; border-bottom: 1px solid rgba(201, 162, 75, 0.2); }
.list td { padding: 3px 6px; border-bottom: 1px solid rgba(255, 255, 255, 0.04); vertical-align: middle; }
.list .num { text-align: right; white-space: nowrap; }
.list .ic { width: 34px; }
.list .ic img { width: 30px; height: 30px; object-fit: contain; display: block; }
.list .src { white-space: nowrap; }
.list .src .btn { margin-left: 4px; }
.nm.r-Unique { color: #d98b3a; }
.nm.r-Rare { color: #e6d36a; }
.nm.r-Magic { color: #8888ff; }
.nm.r-Gem { color: #3eb6a4; }
.nm.r-Currency { color: #c9b98a; }
.bad { color: var(--bad); }
.few { color: #e0a85f; }
</style>
