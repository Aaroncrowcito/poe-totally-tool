<script setup lang="ts">
// "Qué comprar": eliges qué quieres mejorar (daño, EHP, resistencias…) y PoB calcula, hueco a
// hueco, qué mods te aportan más y cuánto margen de mejora hay. Desde cada hueco se lanza una
// búsqueda ponderada en el trade oficial y PoB evalúa los resultados uno a uno.
import { computed, ref, watch } from 'vue'
import { ExternalLink, Search } from 'lucide-vue-next'
import { api, game } from '../../store'
import { pob, summaryOf } from '../../pob/state'
import { RARITY_COLOR, slotLabel } from '../../pob/labels'
import { itemArt } from '../../pob/itemArt'
import { currentLeague } from '../../tradeData'
import {
  formatGain, KPI_OPTIONS, tradeItemToPob, type PobItem, type PobKpi, type PobRecommend, type PobRecoSlot, type PobSummary,
} from '../../../../shared/pob'
import ItemTooltip from './ItemTooltip.vue'
import { tr } from '../../../../shared/i18n'

const reco = ref<PobRecommend | null>(null)
const mine = ref<PobSummary | null>(null)
const busy = ref(false)
const error = ref('')
const cleanErr = (e: unknown) => String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

interface Found { item: PobItem; gain: number | false; price?: { amount: number; currency: string }; account: string }
interface TradeState { busy: boolean; error?: string; url?: string; total?: number; results?: Found[] }
const trade = ref<Record<string, TradeState>>({})

let run = 0
watch(
  () => [pob.current?.xml, pob.guide?.xml, pob.kpi] as const,
  async () => {
    const id = ++run
    reco.value = null
    error.value = ''
    trade.value = {}
    if (!pob.current) return
    busy.value = true
    try {
      mine.value = await summaryOf(pob.current)
      const guide = pob.guide ? await summaryOf(pob.guide) : null
      const guideItems = (guide?.items ?? []).filter((i) => i.slot && !/Flask|Charm/.test(i.slot)).map((i) => ({ slot: i.slot!, raw: i.raw }))
      const r = await api.pob.recommend(pob.current.xml, pob.kpi, guideItems)
      if (id === run) reco.value = r
    } catch (e) {
      if (id === run) error.value = cleanErr(e)
    } finally {
      if (id === run) busy.value = false
    }
  },
  { immediate: true },
)

const kpi = computed(() => pob.kpi)
const kpiLabel = computed(() => KPI_OPTIONS.find((k) => k.id === pob.kpi)?.label ?? '')
const UNIT: Partial<Record<PobKpi, string>> = { dps: 'DPS', ehp: 'EHP', life: tr('de vida'), es: 'de ES', maxhit: tr('de golpe máx.') }
const nf = (v: number, d = 0) => v.toLocaleString('es-ES', { maximumFractionDigits: d })
const gainText = (g: number) => formatGain(kpi.value, g)
/** "Adds 65 to 65 Fire Damage" (valor medio que prueba PoB) -> "Adds # to # Fire Damage (≈65 de media)". */
const modShow = (t: string) => {
  const m = /\b(\d+) to \1\b/.exec(t)
  return m ? tr('{v} (≈{v2} de media)', { v: t.replace(m[0], '# to #'), v2: m[1] }) : t
}
/** "≈ +52 DPS" para los KPI de un solo stat. */
const absText = (g: number) => {
  const u = UNIT[kpi.value]
  return u && reco.value ? `≈ ${g >= 0 ? '+' : '−'}${nf(Math.abs(g * reco.value.current), 0)} ${u}` : ''
}
const currentText = computed(() => {
  if (!reco.value) return ''
  if (kpi.value === 'res') return tr('{v} % entre las cuatro resistencias', { v: nf(reco.value.current) })
  if (kpi.value === 'balanced') return tr('mitad DPS, mitad EHP')
  return `${nf(reco.value.current, 1)} ${UNIT[kpi.value] ?? ''}`
})

// ---------- objetos de la guía ----------
const guideList = computed(() => (reco.value?.guide ?? []).filter((g) => g.gain > 0.0005).sort((a, b) => b.gain - a.gain))

// ---------- huecos: dónde hay más margen ----------
const slots = computed(() =>
  (reco.value?.slots ?? [])
    .filter((s) => s.mods.length)
    .map((s) => ({ ...s, room: Math.max(0, s.idealGain - s.currentGain) }))
    .sort((a, b) => b.room - a.room),
)
const maxRoom = computed(() => Math.max(1e-9, ...slots.value.map((s) => Math.max(s.idealGain, s.currentGain))))
const pctBar = (v: number) => Math.max(0, Math.min(100, (v / maxRoom.value) * 100)) + '%'

// ---------- búsqueda en el trade ----------

// La API de trade sin sesión no permite búsquedas ponderadas ("Query is too complex"), así que se
// piden los objetos que tienen los mods que marques como obligatorios y al menos 2 de los que más
// te aportan, dentro de tu presupuesto; PoB mide cada resultado y se ordenan por mejora.
const TOP_MODS = 8
const CURRENCIES = [
  { id: '', label: tr('ex (equivalente)') },
  { id: 'exalted', label: tr('solo exaltadas') },
  { id: 'divine', label: tr('solo divinas') },
  { id: 'chaos', label: tr('solo caos') },
] as const
const budgetSet = computed(() => !!pob.budget?.amount && pob.budget.amount > 0)

/** Mods obligatorios por hueco: id -> valor mínimo (null = basta con que lo tenga). */
const required = ref<Record<string, Record<string, number | null>>>({})
const isReq = (slot: string, id: string) => !!required.value[slot] && id in required.value[slot]
function toggleReq(slot: string, id: string) {
  const cur = { ...(required.value[slot] ?? {}) }
  if (id in cur) delete cur[id]
  else cur[id] = null
  required.value = { ...required.value, [slot]: cur }
}
function setMin(slot: string, id: string, v: string) {
  const n = Number(v.replace(',', '.'))
  required.value = { ...required.value, [slot]: { ...required.value[slot], [id]: v.trim() && Number.isFinite(n) ? n : null } }
}
const expanded = ref<Record<string, boolean>>({})

function tradeQuery(s: PobRecoSlot) {
  const filters: Record<string, unknown> = {
    type_filters: { filters: { category: { option: s.category }, rarity: { option: 'nonunique' } } },
  }
  if (pob.onlyEquippable && mine.value) filters.req_filters = { filters: { lvl: { max: mine.value.level } } }
  if (budgetSet.value) {
    filters.trade_filters = { filters: { price: { ...(pob.budget.currency ? { option: pob.budget.currency } : {}), max: pob.budget.amount } } }
  }
  const req = required.value[s.slot] ?? {}
  const reqIds = Object.keys(req)
  const stats: unknown[] = []
  if (reqIds.length) stats.push({ type: 'and', filters: reqIds.map((id) => ({ id, ...(req[id] != null ? { value: { min: req[id] } } : {}) })) })
  const rest = s.mods.filter((m) => !(m.id in req)).slice(0, TOP_MODS)
  const need = Math.min(Math.max(0, 2 - reqIds.length), rest.length)
  if (need > 0) stats.push({ type: 'count', value: { min: need }, filters: rest.map((m) => ({ id: m.id })) })
  return {
    query: { status: { option: 'online' }, filters, stats },
    // Con presupuesto: los más caros que caben (suelen ser los mejores); sin él, los más baratos.
    sort: { price: budgetSet.value ? 'desc' : 'asc' },
  }
}

async function searchTrade(s: PobRecoSlot) {
  const xml = pob.current!.xml
  const k = kpi.value
  trade.value = { ...trade.value, [s.slot]: { busy: true } }
  const set = (v: TradeState) => (trade.value = { ...trade.value, [s.slot]: v })
  try {
    const league = await currentLeague()
    const res = await api.trade.search(league, tradeQuery(s))
    const url = `${game.value.links.trade}/search/${game.value.trade.realmPath}${encodeURIComponent(league)}/${res.id}`
    if (!res.result.length) return set({ busy: false, url, total: 0, results: [] })
    const ids: string[] = res.result.slice(0, 20)
    const fetched: any[] = []
    for (let i = 0; i < ids.length; i += 10) fetched.push(...(await api.trade.fetch(ids.slice(i, i + 10), res.id)).result.filter(Boolean))
    const items = fetched.map((r: any) => tradeItemToPob(r.item))
    const gains = await api.pob.scoreItems(xml, k, s.slot, items.map((i: PobItem) => i.raw))
    const results: Found[] = fetched.map((r: any, i: number) => ({
      item: items[i], gain: gains[i] ?? false,
      price: r.listing?.price ? { amount: r.listing.price.amount, currency: r.listing.price.currency } : undefined,
      account: r.listing?.account?.name ?? '',
    }))
    // Más mejora arriba; a igual mejora, el más barato.
    const g = (x: Found) => (x.gain === false ? -1e9 : x.gain)
    results.sort((a, b) => g(b) - g(a) || (a.price?.amount ?? 0) - (b.price?.amount ?? 0))
    set({ busy: false, url, total: res.total, results: results.slice(0, 12) })
  } catch (e) {
    set({ busy: false, error: cleanErr(e) })
  }
}
const open = (url: string) => api.openExternal(url)
/** Mejora frente a tu objeto actual (los resultados se miden contra tu build tal cual). */
const upText = (g: number | false) => (g === false ? tr('PoB no lo pudo leer') : gainText(g))

// Tooltip de objetos.
const hover = ref<{ item: PobItem; x: number; y: number } | null>(null)
const hoverAt = (item: PobItem | null | undefined, e: MouseEvent) => (hover.value = item ? { item, x: e.clientX, y: e.clientY } : null)
</script>

<template>
  <div class="reco">
    <div v-if="!pob.current" class="card muted">
      {{ $t('Importa la build de tu personaje en la pestaña') }} <b>{{ $t('Importar') }}</b> {{ $t('para saber qué te conviene comprar.') }}
    </div>
    <template v-else>
      <div class="card kpis">
        <span class="muted small">{{ $t('Quiero mejorar') }}</span>
        <div class="seg">
          <button v-for="k in KPI_OPTIONS" :key="k.id" :class="{ on: pob.kpi === k.id }" :title="k.hint" @click="pob.kpi = k.id">{{ k.label }}</button>
        </div>
      </div>
      <div class="card kpis">
        <span class="muted small">{{ $t('Quiero gastar como mucho') }}</span>
        <input
          class="budget" type="number" min="0" step="any" :placeholder="$t('sin límite')"
          :value="pob.budget.amount ?? ''"
          @change="pob.budget.amount = ($event.target as HTMLInputElement).value === '' ? null : Math.max(0, Number(($event.target as HTMLInputElement).value))"
        />
        <select v-model="pob.budget.currency" :title="$t('Moneda del precio')">
          <option v-for="c in CURRENCIES" :key="c.id" :value="c.id">{{ c.label }}</option>
        </select>
        <span class="muted small hint">{{ $t('por objeto · "equivalente" incluye los anuncios en otras monedas al cambio del trade') }}</span>
        <span class="grow" />
        <label class="chk small" :title="mine ? `Nivel ${mine.level}` : ''">
          <input v-model="pob.onlyEquippable" type="checkbox" /> {{ $t('Solo objetos que puedo equipar') }}
        </label>
      </div>
      <p v-if="reco" class="muted small">
        {{ $t('Tu personaje ahora:') }} <b class="gold">{{ currentText }}</b>{{ $t('. Las cifras son lo que sube') }} <b>{{ kpiLabel }}</b> {{ $t('según Path of Building.') }}
      </p>

      <p v-if="error" class="error">{{ error }}</p>
      <p v-else-if="busy" class="muted">{{ $t('Probando cada mod en cada hueco de tu build… (unos segundos)') }}</p>

      <template v-else-if="reco">
        <!-- Objetos de la guía -->
        <div v-if="pob.guide" class="card">
          <h3>{{ $t('Objetos de la guía que te suben {kpiLabel}', { kpiLabel }) }}</h3>
          <p v-if="!guideList.length" class="muted small">{{ $t('Ninguno de los objetos de la guía mejora esto en tu build.') }}</p>
          <div v-for="g in guideList" :key="g.slot + g.item.name" class="grow-row" @mousemove="hoverAt(g.item, $event)" @mouseleave="hover = null">
            <img v-if="itemArt(g.item)" :src="itemArt(g.item)!" class="thumb" alt="" />
            <div class="grow">
              <span :style="{ color: RARITY_COLOR[g.item.rarity] }">{{ $gn(g.item.title || g.item.name.split(',')[0]) }}</span>
              <span class="muted small"> · {{ slotLabel(g.slot) }}</span>
            </div>
            <b class="up">{{ gainText(g.gain) }}</b>
            <span class="muted small abs">{{ absText(g.gain) }}</span>
          </div>
        </div>

        <!-- Huecos -->
        <h3 class="sec-t">{{ $t('Dónde invertir') }}</h3>
        <p class="muted small">
          {{ $t('Huecos ordenados por margen de mejora: lo que aporta tu objeto frente a lo que daría uno bueno con los 6 mods que más te suben {kpiLabel} (estimación de PoB con valores medios de cada mod).', { kpiLabel }) }}
        </p>
        <p v-if="!slots.length" class="muted">{{ $t('Ningún mod de equipo cambia este valor en tu build.') }}</p>
        <div class="slots">
          <div v-for="s in slots" :key="s.slot" class="card slot">
            <div class="slot-head">
              <b class="sname">{{ slotLabel(s.slot) }}</b>
              <span class="grow" />
              <span v-if="s.room > 0.0005" class="room">{{ $t('margen {v}', { v: gainText(s.room) }) }}</span>
            </div>
            <div class="cur" @mousemove="hoverAt(s.current, $event)" @mouseleave="hover = null">
              <img v-if="itemArt(s.current)" :src="itemArt(s.current)!" class="thumb" alt="" />
              <span v-if="s.current" :style="{ color: RARITY_COLOR[s.current.rarity] }">{{ $gn(s.current.title || s.current.name.split(',')[0]) }}</span>
              <span v-else class="muted">{{ $t('Hueco vacío') }}</span>
            </div>
            <div class="bars">
              <div class="bar"><i :style="{ width: pctBar(s.currentGain) }" /><span>{{ $t('Tu objeto: {v}', { v: gainText(s.currentGain) }) }}</span></div>
              <div class="bar ideal"><i :style="{ width: pctBar(s.idealGain) }" /><span>{{ $t('Uno bueno: {v}', { v: gainText(s.idealGain) }) }}</span></div>
            </div>
            <div class="mods">
              <span class="muted small">{{ $t('Mods que más te aportan · marca los que quieras exigir en la búsqueda:') }}</span>
              <div v-for="m in expanded[s.slot] ? s.mods : s.mods.slice(0, 6)" :key="m.id" :class="['mod', { req: isReq(s.slot, m.id) }]">
                <label class="grow mchk" :title="isReq(s.slot, m.id) ? $t('Obligatorio en la búsqueda') : 'Marcar como obligatorio'">
                  <input type="checkbox" :checked="isReq(s.slot, m.id)" @change="toggleReq(s.slot, m.id)" />
                  <span>{{ $gm(modShow(m.text)) }}</span>
                </label>
                <input
                  v-if="isReq(s.slot, m.id)" class="minv" type="text" inputmode="decimal" :placeholder="$t('mín.')"
                  :title="$t('Valor mínimo del mod (vacío = cualquiera)')" :value="required[s.slot]?.[m.id] ?? ''"
                  @change="setMin(s.slot, m.id, ($event.target as HTMLInputElement).value)"
                />
                <b class="up">{{ gainText(m.gain) }}</b>
              </div>
              <button v-if="s.mods.length > 6" class="link small" @click="expanded = { ...expanded, [s.slot]: !expanded[s.slot] }">
                {{ expanded[s.slot] ? $t('Ver menos') : $t('Ver los {length} mods', { length: s.mods.length }) }}
              </button>
            </div>
            <div class="row actions">
              <button class="btn sm" :disabled="trade[s.slot]?.busy" @click="searchTrade(s)">
                <Search />{{ trade[s.slot]?.busy ? $t('Buscando…') : $t('Buscar en el trade') }}
              </button>
              <button v-if="trade[s.slot]?.url" class="btn sm ghost" @click="open(trade[s.slot]!.url!)"><ExternalLink />{{ $t('Abrir en la web') }}</button>
            </div>
            <template v-if="trade[s.slot] && !trade[s.slot].busy">
              <p v-if="trade[s.slot].error" class="error small">{{ trade[s.slot].error }}</p>
              <p v-else-if="!trade[s.slot].results?.length" class="muted small">{{ $t('No hay objetos a la venta que cumplan la búsqueda{v}.', { v: budgetSet ? $t(' con ese presupuesto') : '' }) }}</p>
              <div v-else class="results">
                <p class="muted small">
                  {{ $t('{v} a la venta{v2}. De los 20 {v3}, ordenados por lo que te suben {kpiLabel} según PoB:', { v: trade[s.slot].total, v2: budgetSet ? $t(' por {amount} {v} o menos', { amount: pob.budget.amount, v: pob.budget.currency || 'ex' }) : '', v3: budgetSet ? $t('que más se acercan a tu presupuesto') : $t('más baratos'), kpiLabel }) }}
                </p>
                <div v-for="(r, i) in trade[s.slot].results" :key="i" class="res" @mousemove="hoverAt(r.item, $event)" @mouseleave="hover = null">
                  <img v-if="itemArt(r.item)" :src="itemArt(r.item)!" class="thumb sm" alt="" />
                  <span class="grow name" :style="{ color: RARITY_COLOR[r.item.rarity] }">{{ $gn(r.item.title || r.item.base) }}</span>
                  <b :class="r.gain === false ? 'muted' : r.gain > 0 ? 'up' : 'down'">{{ upText(r.gain) }}</b>
                  <span class="price">{{ r.price ? `${r.price.amount} ${r.price.currency}` : $t('sin precio') }}</span>
                </div>
              </div>
            </template>
          </div>
        </div>
        <p class="muted small">
          {{ $t('La búsqueda pide los objetos con los mods que marques y al menos 2 de los que más te aportan (o los que falten hasta 2). Usa la API oficial de trade respetando su límite de peticiones. Cada resultado se mide con PoB contra tu objeto actual en ese hueco; "Abrir en la web" abre la misma búsqueda en pathofexile.com.') }}
        </p>
      </template>
    </template>
    <ItemTooltip v-if="hover" :item="hover.item" :x="hover.x" :y="hover.y" />
  </div>
</template>

<style scoped>
.reco { display: flex; flex-direction: column; gap: 8px; }
.kpis { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 8px 12px; }
.seg { display: inline-flex; flex-wrap: wrap; gap: 3px; padding: 3px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); }
.seg button { background: transparent; border: 0; color: var(--muted); font: inherit; padding: 4px 11px; border-radius: 7px; cursor: pointer; }
.seg button.on { background: var(--bg-4); color: var(--gold-2); box-shadow: inset 0 0 0 1px rgba(201, 162, 75, 0.35); }
.chk { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
.gold { color: var(--gold-2); }
h3 { margin: 0 0 8px; font-family: 'Fontin SmallCaps', var(--font); color: var(--gold); font-weight: normal; }
.sec-t { margin: 8px 0 0; }
.grow-row, .res, .cur { display: flex; align-items: center; gap: 10px; padding: 3px 6px; border-radius: 6px; }
.grow-row:hover, .res:hover { background: var(--bg-3); }
.thumb { width: 38px; height: 38px; object-fit: contain; flex: none; }
.thumb.sm { width: 28px; height: 28px; }
.abs { min-width: 110px; text-align: right; }
.up { color: var(--good); }
.down { color: var(--bad); }
.slots { display: grid; grid-template-columns: repeat(auto-fill, minmax(420px, 1fr)); gap: 10px; }
.slot { display: flex; flex-direction: column; gap: 8px; }
.slot-head { display: flex; align-items: center; gap: 8px; }
.sname { font-family: 'Fontin SmallCaps', var(--font); color: var(--gold); font-size: 16px; }
.room { color: var(--good); font-weight: 600; }
.bars { display: flex; flex-direction: column; gap: 4px; }
.bar { position: relative; height: 20px; border-radius: 5px; background: var(--bg-2); border: 1px solid var(--line); overflow: hidden; }
.bar i { position: absolute; inset: 0 auto 0 0; background: rgba(201, 162, 75, 0.35); }
.bar.ideal i { background: rgba(110, 190, 110, 0.35); }
.bar span { position: relative; padding: 0 8px; font-size: 12.5px; line-height: 18px; }
.mods { display: flex; flex-direction: column; gap: 2px; }
.mod { display: flex; align-items: center; gap: 8px; font-size: 13.5px; color: #a0a0ff; padding: 1px 4px; border-radius: 5px; }
.mod.req { background: rgba(201, 162, 75, 0.12); color: #c8c8ff; }
.mchk { display: flex; align-items: center; gap: 7px; cursor: pointer; }
.mchk input { accent-color: var(--gold); margin: 0; }
.minv { width: 58px; padding: 1px 6px; font-size: 12.5px; }
.link { background: none; border: 0; color: var(--gold-2); cursor: pointer; padding: 2px 0; text-align: left; text-decoration: underline; font: inherit; }
.budget { width: 110px; }
.kpis select { width: auto; min-width: 170px; }
.kpis .budget { width: 110px; flex: none; }
.hint { max-width: 330px; line-height: 1.3; }
.actions { gap: 6px; }
.btn svg { width: 15px; height: 15px; }
.results { display: flex; flex-direction: column; gap: 1px; border-top: 1px solid var(--line); padding-top: 6px; }
.res .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.price { min-width: 90px; text-align: right; color: var(--text); font-size: 13px; }
</style>
