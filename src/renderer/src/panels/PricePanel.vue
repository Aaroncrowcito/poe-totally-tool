<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { api, game } from '../store'
import { currentLeague, getStatIndex, getStatic } from '../tradeData'
import { savedAccount } from '../economy'
import { parseItem, type ParsedItem } from '../../../shared/itemParser'
import {
  applyPreset,
  buildTradeQuery,
  defaultMisc,
  draftStatFilters,
  findStaticId,
  LISTING_STATUS,
  MISC_FLAGS,
  summariseExchange,
  type ExchangeOffer,
  type ListingStatus,
  type Preset,
  type StatFilterDraft,
  type TriState,
} from '../../../shared/trade'
import {
  compareWith,
  defaultPropMin,
  draftPropFilters,
  priceListings,
  suggestedPrice,
  type PricedListing,
  type PropFilter,
} from '../../../shared/priceCheck'
import { fmtEx } from '../../../shared/economy'
import { tr } from '../../../shared/i18n'

const props = defineProps<{ payload?: { itemText?: string; error?: string }; openCount: number }>()

const STATUS_KEY = 'price.status'
const manualText = ref('')
const item = shallowRef<ParsedItem | null>(null)
const filters = ref<StatFilterDraft[]>([])
const propFilters = ref<PropFilter[]>([])
const misc = ref<Record<string, TriState>>({})
const opts = ref({
  status: (localStorage.getItem(STATUS_KEY) as ListingStatus) || 'securable',
  useBaseType: true,
})
watch(() => opts.value.status, (v) => localStorage.setItem(STATUS_KEY, v))
const error = ref<string | null>(null)
const loading = ref(false)
const league = ref('')

const listings = ref<PricedListing[]>([])
const total = ref(0)
const queryId = ref<string | null>(null)
const prices = shallowRef<Record<string, number>>({})
const divine = computed(() => prices.value['Divine Orb'] ?? 0)

const exchangeOffers = ref<ExchangeOffer[]>([])
const payWith = ref('exalted')

const isExchange = computed(
  () => !!item.value && (item.value.rarity === 'Currency' || (!!item.value.stackSize && item.value.mods.length === 0)),
)

async function load(text: string) {
  error.value = null
  listings.value = []
  exchangeOffers.value = []
  queryId.value = null
  pinned.value = null
  hover.value = null
  try {
    item.value = parseItem(text)
  } catch (e: any) {
    item.value = null
    error.value = e.message
    return
  }
  try {
    league.value = await currentLeague()
    if (!isExchange.value) {
      const index = await getStatIndex()
      filters.value = draftStatFilters(item.value, index)
      propFilters.value = draftPropFilters(item.value)
      misc.value = defaultMisc(item.value)
    }
    await search()
  } catch (e: any) {
    error.value = e.message ?? String(e)
  }
}

async function search() {
  if (!item.value) return
  loading.value = true
  error.value = null
  try {
    if (isExchange.value) await searchExchange()
    else await searchItems()
  } catch (e: any) {
    error.value = String(e.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  } finally {
    loading.value = false
  }
}

async function loadPrices() {
  if (Object.keys(prices.value).length) return
  try {
    prices.value = await api.pob.prices(league.value)
  } catch {
    // Sin poe.ninja se enseñan los precios tal cual, sin pasarlos a exaltadas.
  }
}

async function searchItems() {
  const body = buildTradeQuery(item.value!, filters.value, { ...opts.value, misc: misc.value, props: propFilters.value })
  const [res] = await Promise.all([api.trade.search(league.value, body), loadPrices()])
  queryId.value = res.id
  total.value = res.total
  pinned.value = null
  hover.value = null
  listings.value = res.result.length
    ? priceListings((await api.trade.fetch(res.result.slice(0, 10), res.id)).result, savedAccount(), prices.value)
    : []
}

async function searchExchange() {
  const groups = await getStatic()
  const want = findStaticId(groups, item.value!.baseType || item.value!.name)
  if (!want) throw new Error(tr('No encuentro "{v}" en el mercado de intercambio.', { v: item.value!.name }))
  // No tiene sentido pagar un Exalted con Exalteds.
  if (want === payWith.value) payWith.value = want === 'divine' ? 'exalted' : 'divine'
  const res = await api.trade.exchange(league.value, {
    query: { status: { option: 'online' }, have: [payWith.value], want: [want] },
    sort: { have: 'asc' },
    engine: 'new',
  })
  queryId.value = res.id
  total.value = res.total
  exchangeOffers.value = summariseExchange(res.result).slice(0, 12)
}

function openWeb() {
  if (!queryId.value) return
  const base = isExchange.value ? 'exchange' : 'search'
  api.openExternal(`${game.value.links.trade}/${base}/${game.value.trade.realmPath}${encodeURIComponent(league.value)}/${queryId.value}`)
}

// ---------- Filtros ----------

async function preset(p: Preset) {
  if (p === 'reset') {
    if (!item.value) return
    filters.value = draftStatFilters(item.value, await getStatIndex())
    propFilters.value = draftPropFilters(item.value)
    misc.value = defaultMisc(item.value)
    return
  }
  for (const f of filters.value) applyPreset(f, p)
  for (const f of propFilters.value) {
    f.max = undefined
    f.min = p === 'exact' ? Math.floor(f.value) : defaultPropMin(f.key, f.value)
  }
}
/** Filtros por bloques: totales, implícitos/runas y modificadores (prefijos y sufijos). */
const filterGroups = computed(() => {
  const base = (f: StatFilterDraft) => !!f.mod && ['implicit', 'rune', 'enchant'].includes(f.mod.source)
  const order = (f: StatFilterDraft) => (f.mod?.affix === 'prefix' ? 0 : f.mod?.affix === 'suffix' ? 1 : 2)
  return [
    { title: tr('Totales'), hint: tr('suma de varias líneas, como en trade'), list: filters.value.filter((f) => f.pseudo) },
    { title: tr('Implícitos, runas y encantamientos'), hint: '', list: filters.value.filter(base) },
    { title: tr('Modificadores'), hint: '', list: filters.value.filter((f) => !f.pseudo && !base(f)).sort((x, y) => order(x) - order(y)) },
  ].filter((g) => g.list.length)
})
const hasTiers = computed(() => filters.value.some((f) => f.tierMin != null))
/** Un campo numérico vacío vale "sin límite". */
const num = (v: unknown) => (v === '' || v == null || !Number.isFinite(Number(v)) ? undefined : Number(v))
const miscActive = computed(() => Object.values(misc.value).filter((v) => v !== 'any').length)

// ---------- Resultados ----------

const suggestion = computed(() => suggestedPrice(listings.value))

/** Junta los anuncios que caen casi en el mismo sitio (mismo precio): una marca con cuántos son. */
function groupTicks(ts: { l: PricedListing; left: number }[]) {
  const out: { l: PricedListing; left: number; n: number; used: boolean }[] = []
  for (const t of [...ts].sort((a, b) => a.left - b.left)) {
    const last = out[out.length - 1]
    if (last && t.left - last.left < 1.5) {
      last.n++
      last.used ||= t.l.used
    } else out.push({ ...t, n: 1, used: t.l.used })
  }
  return out
}

/** Barra de precios: cada anuncio de otros en escala logarítmica, con la marca del sugerido. */
const bar = computed(() => {
  const pts = listings.value.filter((l) => !l.own && l.ex != null && l.ex > 0)
  if (!pts.length || !suggestion.value) return null
  const lo = Math.min(...pts.map((l) => l.ex!))
  const hi = Math.max(...pts.map((l) => l.ex!))
  const L = Math.log(lo)
  const span = Math.log(hi) - L
  // Margen del 4 % a cada lado para que las marcas de los extremos no se corten.
  const pos = (v: number) => (span > 0 ? 4 + ((Math.log(v) - L) / span) * 92 : 50)
  return {
    lo,
    hi,
    ticks: groupTicks(pts.map((l) => ({ l, left: pos(l.ex!) }))),
    floor: pos(suggestion.value.ex),
  }
})
const fmtValue = (ex: number) => (divine.value && ex >= divine.value ? `${fmtEx(ex / divine.value)} div` : `${fmtEx(ex)} ex`)

/** Lo que se compara en el tooltip: lo que se ha buscado (pseudos, mods y propiedades). */
const compareRows = computed(() => [
  ...propFilters.value.filter((p) => p.enabled).map((p) => ({ label: p.label, mine: p.value, prop: p.key })),
  ...filters.value
    .filter((f) => f.enabled && f.value != null && !f.noMin)
    .map((f) => (f.pseudo ? { label: f.stat!.text, mine: f.value!, pseudoId: f.stat!.id } : { label: f.label, mine: f.value!, template: f.mod!.template })),
])

const hover = ref<PricedListing | null>(null)
const pinned = ref<PricedListing | null>(null)
const tipEl = ref<HTMLElement | null>(null)
const tipPos = ref({ x: 0, y: 0 })
const tip = computed(() => pinned.value ?? hover.value)
/** Mods del anuncio en bloques, como en el juego: implícitos/runas y luego el resto. */
const tipParts = computed(() => {
  if (!tip.value) return []
  const isBase = (k: string) => k === 'implicit' || k === 'rune' || k === 'enchant'
  return [tip.value.lines.filter((m) => isBase(m.kind)), tip.value.lines.filter((m) => !isBase(m.kind))].filter((x) => x.length)
})
const tipRows = computed(() => (tip.value ? compareWith(tip.value.parsed, compareRows.value) : []))

function onMove(e: MouseEvent, l: PricedListing) {
  if (pinned.value) return
  hover.value = l
  place(e)
}
function place(e: MouseEvent) {
  const pad = 16
  const w = tipEl.value?.offsetWidth ?? 420
  const h = tipEl.value?.offsetHeight ?? 300
  let x = e.clientX + pad
  let y = e.clientY + pad
  if (x + w > window.innerWidth - 8) x = Math.max(8, e.clientX - w - pad)
  if (y + h > window.innerHeight - 8) y = Math.max(8, window.innerHeight - h - 8)
  tipPos.value = { x, y }
}
function togglePin(e: MouseEvent, l: PricedListing) {
  pinned.value = pinned.value?.id === l.id ? null : l
  hover.value = l
  place(e)
}
const fmtDiff = (d: number) => `${d > 0 ? '+' : ''}${d}`
const show = (n: number) => +n.toFixed(1)

function ago(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (!Number.isFinite(mins)) return ''
  if (mins < 60) return `${mins} min`
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h`
  return `${Math.round(mins / 1440)} d`
}

const fmt = (n: number) => (n >= 10 ? n.toFixed(0) : n >= 1 ? n.toFixed(2).replace(/\.?0+$/, '') : n.toPrecision(2))

watch(
  () => props.openCount,
  () => {
    if (props.payload?.error) {
      error.value = props.payload.error
      item.value = null
    }
    if (props.payload?.itemText) load(props.payload.itemText)
  },
  { immediate: true },
)
</script>

<template>
  <div>
    <h2>{{ $t('Price check') }}</h2>

    <div v-if="!item" class="card">
      <p class="muted small">
        {{ $t('En el juego pasa el ratón sobre un objeto y pulsa el atajo de precios. También puedes pegar aquí el texto de un objeto (Ctrl+C en el juego; con Ctrl+Alt+C salen también los tiers):') }}
      </p>
      <textarea v-model="manualText" rows="6" :placeholder="$t('Item Class: …')"></textarea>
      <div class="row" style="margin-top: 8px">
        <button class="btn primary" :disabled="!manualText.trim()" @click="load(manualText)">{{ $t('Analizar') }}</button>
      </div>
    </div>

    <p v-if="error" class="error">{{ error }}</p>

    <template v-if="item">
      <div class="card head">
        <div :class="['name', `rarity-${item.rarity}`]">{{ $gn(item.name) }}</div>
        <div v-if="item.baseType !== item.name" class="muted">{{ $gn(item.baseType) }}</div>
        <div class="row wrap small muted" style="margin-top: 4px">
          <span>{{ item.itemClass }}</span>
          <span v-if="item.itemLevel">{{ $t('· ilvl {itemLevel}', { itemLevel: item.itemLevel }) }}</span>
          <span v-if="item.quality">{{ $t('· calidad {quality}%', { quality: item.quality }) }}</span>
          <span v-if="item.waystoneTier">{{ $t('· tier {waystoneTier}', { waystoneTier: item.waystoneTier }) }}</span>
          <span v-if="item.stackSize">· x{{ item.stackSize }}</span>
          <span v-if="item.corrupted" class="badge" style="color: var(--bad)">{{ $t('Corrupto') }}</span>
        </div>
        <div class="row small muted" style="margin-top: 6px">
          <span>{{ $t('Liga: {league}', { league }) }}</span>
          <span class="grow"></span>
          <button class="btn sm ghost" @click="item = null; manualText = ''">{{ $t('Otro objeto') }}</button>
        </div>
      </div>

      <!-- Moneda y objetos apilables: mercado de intercambio -->
      <template v-if="isExchange">
        <div class="row" style="margin-top: 10px">
          <span class="muted small">{{ $t('Pagar con') }}</span>
          <select v-model="payWith" style="width: auto" @change="search">
            <option value="exalted">{{ $t('Exalted Orb') }}</option>
            <option value="divine">{{ $t('Divine Orb') }}</option>
            <option value="chaos">{{ $t('Chaos Orb') }}</option>
          </select>
          <span class="grow"></span>
          <button class="btn primary" :disabled="loading" @click="search">{{ loading ? $t('Buscando…') : $t('Actualizar') }}</button>
        </div>
        <table v-if="exchangeOffers.length" class="list" style="margin-top: 10px">
          <tr><th>{{ $t('Precio por unidad') }}</th><th>{{ $t('Stock') }}</th><th>{{ $t('Vendedor') }}</th></tr>
          <tr v-for="(o, i) in exchangeOffers" :key="i">
            <td><b>{{ fmt(o.ratio) }}</b> {{ payWith }}</td>
            <td>{{ o.stock }}</td>
            <td class="muted">{{ o.account }}</td>
          </tr>
        </table>
      </template>

      <!-- Objetos con mods: búsqueda normal -->
      <template v-else>
        <div class="row between" style="margin-top: 12px">
          <h3 style="margin: 0">{{ $t('Filtros') }}</h3>
          <div class="row presets">
            <button class="btn sm" :disabled="!hasTiers" :title="hasTiers ? $t('Cada mod al mínimo de su tier (Divine solo cambia el valor dentro del tier)') : $t('Copia el objeto con Ctrl+Alt+C para ver los tiers')" @click="preset('tier')">{{ $t('Mínimo del tier') }}</button>
            <button class="btn sm" :title="$t('Como mínimo, los valores exactos de tu objeto')" @click="preset('exact')">{{ $t('Exacto') }}</button>
            <button class="btn sm ghost" :title="$t('Volver a los filtros de cuando se abrió el objeto')" @click="preset('reset')">{{ $t('↻ Reset') }}</button>
          </div>
        </div>
        <p class="muted small hint">{{ $t('Mínimo al 90 % de tu objeto y sin máximo (un máximo escondería objetos mejores). Deja un campo vacío para no limitarlo.') }}</p>

        <template v-if="propFilters.length">
          <div class="group-title">{{ $t('Propiedades') }}</div>
          <div v-for="p in propFilters" :key="p.key" class="filter prop">
            <input v-model="p.enabled" type="checkbox" />
            <span class="grow txt">{{ p.label }} <span class="muted">{{ show(p.value) }}</span></span>
            <input :value="p.min" class="num" type="number" :placeholder="$t('mín')" :title="$t('Mínimo')" @input="p.min = num(($event.target as HTMLInputElement).value)" />
            <input :value="p.max" class="num" type="number" :placeholder="$t('máx')" :title="$t('Máximo')" @input="p.max = num(($event.target as HTMLInputElement).value)" />
          </div>
        </template>

        <template v-for="g in filterGroups" :key="g.title">
          <div class="group-title">{{ g.title }} <span v-if="g.hint" class="muted">· {{ g.hint }}</span></div>
          <div v-for="f in g.list" :key="filters.indexOf(f)" :class="['filter', { off: !f.stat, folded: f.foldedInto, pseudo: f.pseudo }]">
            <input v-model="f.enabled" type="checkbox" :disabled="!f.stat" />
            <span class="grow txt">
              {{ f.mod ? $gm(f.label) : f.label }}
              <span v-if="f.mod && f.mod.source !== 'explicit'" class="badge">{{ f.mod.source }}</span>
              <span v-if="f.mod?.affix" :class="['badge', 'affix', f.mod.affix]">{{ f.mod.affix === 'prefix' ? $t('Prefijo') : $t('Sufijo') }}</span>
              <span v-if="f.mod?.tier" class="badge">T{{ f.mod.tier }}</span>
              <span v-if="f.foldedInto" class="muted small"> {{ $t('· ya cuenta en {foldedInto}', { foldedInto: f.foldedInto }) }}</span>
              <span v-if="f.invert" class="muted small" :title="$t('Trade guarda esta línea como su contraria en negativo')"> {{ $t('· en trade va en negativo: máx {max} = al menos {v}', { max: f.max, v: f.max != null ? -f.max : '' }) }}</span>
              <span v-if="!f.stat" class="muted small"> {{ $t('(no encontrado en trade)') }}</span>
            </span>
            <template v-if="f.stat && !f.noMin && f.value != null">
              <input :value="f.min" class="num" type="number" :placeholder="$t('mín')" :title="$t('Mínimo')" @input="f.min = num(($event.target as HTMLInputElement).value)" />
              <input :value="f.max" class="num" type="number" :placeholder="$t('máx')" :title="$t('Máximo')" @input="f.max = num(($event.target as HTMLInputElement).value)" />
            </template>
          </div>
        </template>
        <p v-if="!filters.length && !propFilters.length" class="muted small">{{ $t('Este objeto no tiene mods que filtrar.') }}</p>

        <details class="misc">
          <summary>{{ $t('Más filtros') }} <span v-if="miscActive" class="muted">{{ $t('({miscActive} activos)', { miscActive }) }}</span></summary>
          <p class="muted small">{{ $t('Los intentos fallidos (corruptos, crafteados…) llenan el mercado de objetos baratos y bajan el precio: quítalos si tu objeto no lo es.') }}</p>
          <div class="misc-grid">
            <label v-for="m in MISC_FLAGS" :key="m.id" class="row">
              <span class="grow">{{ m.label }}</span>
              <select v-model="misc[m.id]">
                <option value="any">{{ $t('Da igual') }}</option>
                <option value="true">{{ $t('Sí') }}</option>
                <option value="false">{{ $t('No') }}</option>
              </select>
            </label>
          </div>
        </details>

        <div class="row wrap small" style="margin-top: 10px">
          <label class="row">{{ $t('Anuncios') }}
            <select v-model="opts.status" style="width: auto">
              <option v-for="s in LISTING_STATUS" :key="s.id" :value="s.id">{{ s.label }}</option>
            </select>
          </label>
          <label class="row"><input v-model="opts.useBaseType" type="checkbox" /> {{ $t('Misma base') }}</label>
        </div>
        <p v-if="opts.status === 'any'" class="muted small warn">{{ $t('Con "Todos" salen anuncios viejos de pestaña que a menudo ya se vendieron: el más barato puede no existir.') }}</p>
        <div class="row" style="margin-top: 10px">
          <button class="btn primary" :disabled="loading" @click="search">{{ loading ? $t('Buscando…') : $t('Buscar') }}</button>
          <button class="btn" :disabled="!queryId" @click="openWeb">{{ $t('Abrir en trade ↗') }}</button>
          <span class="grow"></span>
          <span v-if="queryId" class="muted small">{{ $t('{total} resultados', { total }) }}</span>
        </div>

        <div v-if="suggestion" class="card suggest">
          <div class="row">
            <span class="muted">{{ $t('Precio sugerido') }}</span>
            <b class="big">{{ fmtValue(suggestion.ex) }}</b>
            <span v-if="divine && suggestion.ex >= divine" class="muted small">{{ $t('({v} ex)', { v: fmtEx(suggestion.ex) }) }}</span>
          </div>
          <div v-if="bar" class="pbar">
            <div class="track"></div>
            <div
              v-for="t in bar.ticks"
              :key="t.l.id"
              :class="['tick', { used: t.used, pinned: pinned?.id === t.l.id, many: t.n > 1 }]"
              :style="{ left: `${t.left}%` }"
              :title="t.n > 1 ? `${t.n} anuncios a ${fmtValue(t.l.ex!)}` : undefined"
              @mousemove="onMove($event, t.l)"
              @mouseleave="!pinned && (hover = null)"
              @click="togglePin($event, t.l)"
            ><span v-if="t.n > 1">{{ t.n }}</span></div>
            <div class="floor" :style="{ left: `${bar.floor}%` }"><span>{{ $t('sugerido') }}</span></div>
            <span class="edge lo">{{ fmtValue(bar.lo) }}</span>
            <span v-if="bar.hi > bar.lo" class="edge hi">{{ fmtValue(bar.hi) }}</span>
          </div>
          <p class="small muted" style="margin: 4px 0 0">
            {{ $t('Mediana de los') }} {{ suggestion.samples }} {{ $t('más baratos de otros vendedores (marcados ✓), de los') }} {{ total }} {{ $t('que cumplen los filtros.') }}
            <template v-if="listings.some((l) => l.own)"> {{ $t('Tus anuncios no cuentan.') }}</template>
          </p>
          <p v-if="suggestion.samples < 3" class="small few">{{ $t('Hay muy pocos parecidos: tómalo como orientativo o afloja algún filtro.') }}</p>
        </div>

        <table v-if="listings.length" class="list" style="margin-top: 10px">
          <tr><th></th><th>{{ $t('Precio') }}</th><th>{{ $t('Hace') }}</th><th>{{ $t('Vendedor') }}</th></tr>
          <tr
            v-for="l in listings"
            :key="l.id"
            :class="{ own: l.own, pinned: pinned?.id === l.id }"
            @mousemove="onMove($event, l)"
            @mouseleave="!pinned && (hover = null)"
            @click="togglePin($event, l)"
          >
            <td class="ok">{{ l.used ? '✓' : '' }}</td>
            <td>
              <template v-if="l.price">
                <b>{{ +l.price.amount.toFixed(2) }}</b> {{ l.price.currency }}
                <span v-if="l.ex != null && l.price.currency !== 'exalted'" class="muted small">{{ $t('≈ {v} ex', { v: fmtEx(l.ex) }) }}</span>
              </template>
              <span v-else class="muted">{{ $t('sin precio') }}</span>
            </td>
            <td class="muted">{{ ago(l.indexed) }}</td>
            <td class="muted">{{ l.account }} <span v-if="l.own" class="badge">{{ $t('tuyo') }}</span></td>
          </tr>
        </table>
        <p v-if="listings.length" class="muted small">{{ $t('Pasa el ratón por un anuncio para compararlo con el tuyo; haz clic para dejarlo fijo.') }}</p>
        <p v-else-if="queryId && !loading" class="muted">{{ $t('Sin resultados. Prueba a desactivar filtros o bajar mínimos.') }}</p>
      </template>
    </template>

    <Teleport to="body">
      <div v-if="tip" ref="tipEl" class="eco-tip" :style="{ left: `${tipPos.x}px`, top: `${tipPos.y}px` }">
        <div class="tip-head">
          <div :class="['tip-name', `r-${tip.rarity || 'Other'}`]">{{ tip.itemName }}</div>
        </div>
        <div class="tip-body">
          <div class="tip-meta">
            <span v-if="tip.ilvl">{{ $t('ilvl {ilvl}', { ilvl: tip.ilvl }) }}</span>
            <span v-if="tip.price">{{ +tip.price.amount.toFixed(2) }} {{ tip.price.currency }}</span>
            <span>{{ tip.account }}</span>
          </div>
          <table v-if="tipRows.length" class="cmp">
            <tr><th></th><th class="num">{{ $t('Tuyo') }}</th><th class="num">{{ $t('Este') }}</th><th class="num"></th></tr>
            <tr v-for="(r, i) in tipRows" :key="i">
              <td class="cl-l">{{ r.label }}</td>
              <td class="num">{{ show(r.mine) }}</td>
              <td class="num">{{ r.theirs != null ? show(r.theirs) : '—' }}</td>
              <td :class="['num', r.diff == null ? 'muted' : r.diff > 0 ? 'win' : r.diff < 0 ? 'lose' : 'muted']">
                {{ r.diff == null ? $t('no lo tiene') : r.diff === 0 ? '=' : fmtDiff(r.diff) }}
              </td>
            </tr>
          </table>
          <p class="muted small legend">{{ $t('Verde: el tuyo es mejor en esa línea. Rojo: lo es este anuncio.') }}</p>
          <div v-for="(part, pi) in tipParts" :key="pi" class="tip-mods">
            <div v-for="(m, i) in part" :key="i" :class="['mod', m.kind]">
              <span v-if="m.affix" :class="['afx', m.affix]" :title="m.affix === 'prefix' ? $t('Prefijo') : $t('Sufijo')">{{ m.affix === 'prefix' ? 'P' : 'S' }}{{ m.tier }}</span>{{ $gm(m.text) }}
            </div>
          </div>
          <div v-if="tip.corrupted" class="mod corrupted">{{ $t('Corrupto') }}</div>
          <p v-if="pinned" class="muted small" style="margin: 6px 0 0">{{ $t('Fijado: haz clic otra vez en el anuncio para soltarlo.') }}</p>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style>
.eco-tip .cmp { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 6px; text-align: left; }
.eco-tip .cmp th { font-weight: 600; color: var(--muted); font-size: 11px; padding: 2px 4px; }
.eco-tip .cmp td { padding: 2px 4px; border-top: 1px solid rgba(255, 255, 255, 0.05); }
.eco-tip .cmp .num { text-align: right; white-space: nowrap; width: 1%; }
.eco-tip .cmp .cl-l { color: #8888ff; }
.eco-tip .cmp .win { color: var(--good); }
.eco-tip .cmp .lose { color: var(--bad); }
.eco-tip .afx { display: inline-block; min-width: 26px; margin-right: 6px; padding: 0 4px; border-radius: 3px; font-size: 10.5px; line-height: 15px; vertical-align: 1px; }
.eco-tip .afx.prefix { color: #7fb3ff; background: rgba(127, 179, 255, 0.14); }
.eco-tip .afx.suffix { color: #e8c873; background: rgba(232, 200, 115, 0.14); }
.eco-tip .legend { margin: 4px 0 0; font-size: 11px; }
</style>

<style scoped>
.head .name { font-size: 17px; font-weight: 600; }
.between { justify-content: space-between; align-items: center; }
.presets { gap: 6px; }
.hint { margin: 4px 0 6px; }
.filter { display: flex; gap: 8px; align-items: center; padding: 4px 0; border-bottom: 1px solid var(--line); }
.filter.off { opacity: 0.55; }
.filter.folded .txt { opacity: 0.6; }
.filter.pseudo .txt, .filter.prop .txt { color: var(--gold-2); }
.filter .txt { font-size: 13px; }
.group-title { margin: 14px 0 2px; padding-bottom: 4px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--gold); border-bottom: 1px solid rgba(201, 162, 75, 0.35); }
.group-title .muted { text-transform: none; letter-spacing: 0; font-size: 11.5px; }
.badge.affix.prefix { color: #7fb3ff; border-color: rgba(127, 179, 255, 0.4); }
.badge.affix.suffix { color: #e8c873; border-color: rgba(232, 200, 115, 0.4); }
.filter .num { width: 64px; }
label.row { gap: 5px; cursor: pointer; }
.misc { margin-top: 10px; }
.misc summary { cursor: pointer; font-size: 13px; }
.misc-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 260px)); gap: 4px 24px; }
.misc-grid select { width: auto; }
.warn { color: #e0a85f; }
.suggest { margin-top: 10px; }
.suggest .row { gap: 8px; align-items: baseline; }
.suggest .big { font-size: 20px; color: var(--gold-2); }
.few { color: #e0a85f; margin: 4px 0 0; }
/* Barra de precios */
.pbar { position: relative; height: 34px; margin: 26px 0 22px; }
.pbar .track { position: absolute; inset: 0; background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(201, 162, 75, 0.18); border-radius: 4px; }
.pbar .tick { position: absolute; z-index: 2; top: 5px; bottom: 5px; width: 10px; transform: translateX(-50%); border-radius: 2px; background: rgba(201, 162, 75, 0.35); cursor: pointer; }
.pbar .tick.used { background: #c9a24b; }
.pbar .tick.many { width: 22px; display: flex; align-items: center; justify-content: center; }
.pbar .tick span { font-size: 11px; font-weight: 700; color: #1a140c; }
.pbar .tick:hover, .pbar .tick.pinned { background: var(--gold-2); box-shadow: 0 0 0 2px rgba(232, 200, 115, 0.35); }
.pbar .floor { position: absolute; z-index: 1; top: -8px; bottom: -4px; width: 2px; transform: translateX(-50%); background: var(--good); pointer-events: none; }
.pbar .floor span { position: absolute; bottom: 100%; left: 50%; transform: translateX(-50%); margin-bottom: 2px; padding: 0 5px; font-size: 10.5px; line-height: 15px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--good); background: rgba(10, 8, 6, 0.9); border: 1px solid var(--good); border-radius: 3px; white-space: nowrap; }
.pbar .edge { position: absolute; top: 100%; margin-top: 3px; font-size: 11px; color: var(--muted); }
.pbar .edge.lo { left: 0; }
.pbar .edge.hi { right: 0; }
.list tr { cursor: pointer; }
.list tr.own { opacity: 0.5; }
.list tr.pinned td { background: rgba(201, 162, 75, 0.12); }
.list .ok { width: 14px; color: var(--good); }
</style>
