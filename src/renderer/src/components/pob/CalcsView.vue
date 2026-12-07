<script setup lang="ts">
// Pestaña "Cálculos": de dónde sale cada número de la build. Daño por tipo, base / aumentado /
// más de cada stat con sus fuentes, composición de la defensa, curvas de nivel y escenarios
// "¿y si…?" calculados por el motor de PoB.
import { computed, ref, watch } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import { api } from '../../store'
import { pob, type BuildSlot } from '../../pob/state'
import type { PobCalcSource, PobCalcs, PobSummary, PobWhatIf } from '../../../../shared/pob'
import { tr } from '../../../../shared/i18n'

const props = defineProps<{ slot: BuildSlot; summary: PobSummary }>()

const calcs = ref<PobCalcs | null>(null)
const what = ref<PobWhatIf | null>(null)
const error = ref('')
const whatBusy = ref(false)
const clean = (e: unknown) => String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

watch(
  () => pob[props.slot]?.xml,
  async (xml) => {
    if (!xml) return
    error.value = ''
    try {
      const c = await api.pob.calcs(xml)
      if (pob[props.slot]?.xml === xml) calcs.value = c
    } catch (e) {
      error.value = clean(e)
    }
    whatBusy.value = true
    try {
      const w = await api.pob.whatIf(xml)
      if (pob[props.slot]?.xml === xml) what.value = w
    } catch (e) {
      error.value = clean(e)
    } finally {
      whatBusy.value = false
    }
  },
  { immediate: true },
)

const nf = (v: number, d = 0) => v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })
const pct = (v: number) => (v > 0 ? '+' : '') + nf(v, 1) + ' %'

// ---------- daño ----------
const TYPE_ES: Record<string, string> = { Physical: tr('Físico'), Lightning: tr('Rayo'), Cold: tr('Hielo'), Fire: tr('Fuego'), Chaos: tr('Caos') }
const dmgTypes = computed(() => {
  const d = calcs.value?.damage
  if (!d) return []
  return d.types.filter((t) => t.avg > 0 || t.max > 0).map((t) => ({ ...t, share: d.total > 0 ? (t.avg / d.total) * 100 : 0 }))
})
const dps = computed(() => {
  const r = props.summary.raw ?? {}
  return r.FullDPS || r.CombinedDPS || r.TotalDPS || 0
})

// ---------- stats y fuentes ----------
const STAT_ES: Record<string, string> = {
  Life: tr('Vida máxima'), EnergyShield: tr('Escudo de energía'), Mana: tr('Maná máximo'), Spirit: tr('Espíritu'), Armour: tr('Armadura'),
  Evasion: tr('Evasión'), Str: tr('Fuerza'), Dex: tr('Destreza'), Int: tr('Inteligencia'), Accuracy: tr('Precisión'),
}
const SLOT_ES: Record<string, string> = {
  'Weapon 1': tr('arma'), 'Weapon 2': tr('mano secundaria'), Helmet: tr('casco'), 'Body Armour': tr('armadura corporal'), Gloves: tr('guantes'),
  Boots: tr('botas'), Amulet: tr('amuleto'), 'Ring 1': tr('anillo 1'), 'Ring 2': tr('anillo 2'), 'Ring 3': tr('anillo 3'), Belt: tr('cinturón'),
  'Flask 1': tr('frasco 1'), 'Flask 2': tr('frasco 2'), 'Charm 1': tr('fetiche 1'), 'Charm 2': tr('fetiche 2'), 'Charm 3': tr('fetiche 3'),
  keystone: tr('piedra angular'), notable: tr('notable'), ascendancy: tr('ascendencia'), node: tr('nodo'),
}
const OTHER_ES: Record<string, string> = { Strength: tr('Fuerza'), Dexterity: tr('Destreza'), Intelligence: tr('Inteligencia') }
function srcLabel(s: PobCalcSource): { kind: string; name: string } {
  switch (s.kind) {
    case 'item': return { kind: tr('Objeto') + (s.where ? ` · ${SLOT_ES[s.where] ?? s.where}` : ''), name: s.name }
    case 'tree': return { kind: tr('Árbol') + (s.where ? ` · ${SLOT_ES[s.where] ?? s.where}` : ''), name: s.name }
    case 'skill': return { kind: tr('Gema'), name: s.name }
    case 'quest': return { kind: tr('Misión'), name: s.name }
    case 'base': return { kind: 'Base', name: tr('Del personaje y su nivel') }
    default: return OTHER_ES[s.name] ? { kind: tr('Atributo'), name: `Por ${OTHER_ES[s.name].toLowerCase()}` } : { kind: tr('Otro'), name: s.name }
  }
}
const srcValue = (s: PobCalcSource) => (s.type === 'BASE' ? (s.value > 0 ? '+' : '') + nf(s.value, Number.isInteger(s.value) ? 0 : 1) : s.type === 'INC' ? (s.value > 0 ? '+' : '') + nf(s.value) + ' %' : (s.value > 0 ? '+' : '') + nf(s.value) + tr(' % más'))
const statRows = computed(() => (calcs.value?.stats ?? []).filter((s) => s.total || s.base || s.sources.length))
const openStat = ref<string | null>('Life')

// ---------- defensa ----------
const def = computed(() => calcs.value?.defence)
const poolParts = computed(() => {
  const d = def.value
  if (!d) return []
  const parts = [
    { k: 'life', label: tr('Vida'), v: d.life },
    { k: 'es', label: tr('Escudo de energía'), v: d.es },
    { k: 'ward', label: tr('Guarda'), v: d.ward },
  ].filter((p) => p.v > 1)
  const sum = parts.reduce((a, p) => a + p.v, 0) || 1
  return parts.map((p) => ({ ...p, share: (p.v / sum) * 100 }))
})
const RES = ['Fire', 'Cold', 'Lightning', 'Chaos'] as const
const RES_ES = { Fire: tr('Fuego'), Cold: tr('Hielo'), Lightning: tr('Rayo'), Chaos: tr('Caos') }
const resRows = computed(() => {
  const r = props.summary.raw ?? {}
  return RES.map((el) => {
    const now = r[`${el}Resist`] ?? 0
    const missing = r[`Missing${el}Resist`] ?? 0
    const over = r[`${el}ResistOverCap`] ?? 0
    const total = r[`${el}ResistTotal`] ?? now
    return { el, label: RES_ES[el], now, max: now + missing, diff: missing > 0 ? -missing : over, total }
  })
})

// ---------- curvas ----------
const curve = ref<'gem' | 'char'>('gem')
const points = computed(() => {
  const w = what.value
  if (!w) return []
  const list = curve.value === 'gem' ? w.gem : w.char
  const cur = curve.value === 'gem' ? w.gemLevel : w.charLevel
  const now = list.find((p) => p.level === cur) ?? { dps: w.base.dps, ehp: w.base.ehp }
  const maxDps = Math.max(1, ...list.map((p) => p.dps))
  return list.map((p) => ({
    ...p, now: p.level === cur, h: (p.dps / maxDps) * 100,
    dDps: now.dps > 0 ? ((p.dps - now.dps) / now.dps) * 100 : 0,
    dEhp: now.ehp > 0 ? ((p.ehp - now.ehp) / now.ehp) * 100 : 0,
  }))
})

// ---------- escenarios ----------
const SCEN_ES: Record<string, { t: string; d: string }> = {
  mob: { t: tr('Contra un monstruo normal'), d: tr('No es jefe y tiene 0 % de resistencias.') },
  boss: { t: tr('Contra un jefe estándar'), d: tr('Jefe de mapa normal.') },
  pinnacle: { t: tr('Contra un jefe pináculo'), d: tr('Guardianes y jefes pináculo: más resistencias y menos efecto de estados.') },
  uber: { t: tr('Contra un jefe pináculo uber'), d: tr('La versión más dura de los jefes pináculo.') },
  noCharges: { t: tr('Sin cargas ni Embestida'), d: tr('Sin cargas de poder, frenesí ni aguante y sin Embestida.') },
  fullCharges: { t: tr('Cargas al máximo + Embestida + electrocutado'), d: tr('Todas las cargas, Embestida y el enemigo electrocutado.') },
}
const scenarios = computed(() => {
  const w = what.value
  if (!w) return []
  return w.scenarios.map((s) => ({
    ...s, ...SCEN_ES[s.id],
    dDps: w.base.dps > 0 ? ((s.dps - w.base.dps) / w.base.dps) * 100 : 0,
    dEhp: w.base.ehp > 0 ? ((s.ehp - w.base.ehp) / w.base.ehp) * 100 : 0,
    same: Math.abs(s.dps - w.base.dps) < 0.01 && Math.abs(s.ehp - w.base.ehp) < 0.01,
  }))
})
const cls = (v: number) => (Math.abs(v) < 0.05 ? 'same' : v > 0 ? 'up' : 'down')

// ---------- cobertura ----------
const cover = computed(() => {
  const u = calcs.value?.unparsed
  if (!u) return null
  const ok = u.total - u.bad.length
  return { ok, total: u.total, pc: u.total ? (ok / u.total) * 100 : 100, bad: u.bad }
})
const hasGuide = computed(() => !!pob.guide && props.slot === 'current')
</script>

<template>
  <div class="cv">
    <p v-if="error" class="error small">{{ error }}</p>
    <p v-if="!calcs && !error" class="muted">{{ $t('Calculando…') }}</p>

    <template v-if="calcs">
      <!-- Daño -->
      <section class="card">
        <header>
          <h4>{{ $t('Daño de la habilidad principal') }}</h4>
          <span v-if="calcs.mainSkill" class="tag">{{ $gn(calcs.mainSkill) }}</span>
        </header>
        <div class="kpis">
          <div><span>{{ $t('DPS total') }}</span><b class="gold">{{ nf(dps, 1) }}</b></div>
          <div><span>{{ $t('Golpe medio{v}', { v: calcs.damage.hand ? $t(' (mano principal)') : '' }) }}</span><b>{{ nf(calcs.damage.average, 1) }}</b></div>
        </div>
        <template v-if="dmgTypes.length">
          <div class="mix">
            <span v-for="t in dmgTypes" :key="t.type" :class="['seg', t.type]" :style="{ width: t.share + '%' }" :title="`${TYPE_ES[t.type]} ${nf(t.share, 1)} %`" />
          </div>
          <table class="tbl">
            <thead><tr><th>{{ $t('Tipo') }}</th><th>{{ $t('Mínimo') }}</th><th>{{ $t('Máximo') }}</th><th>{{ $t('Medio') }}</th><th>{{ $t('Parte') }}</th></tr></thead>
            <tbody>
              <tr v-for="t in dmgTypes" :key="t.type">
                <td><i :class="['dot', t.type]" />{{ TYPE_ES[t.type] }}</td>
                <td>{{ nf(t.min) }}</td><td>{{ nf(t.max) }}</td><td>{{ nf(t.avg, 1) }}</td><td>{{ nf(t.share, 1) }} %</td>
              </tr>
            </tbody>
          </table>
        </template>
        <p v-else class="muted small">{{ $t('Esta habilidad no hace daño de golpe (o el motor no lo calcula).') }}</p>
      </section>

      <!-- Stats y fuentes -->
      <section class="card">
        <header>
          <h4>{{ $t('De dónde sale cada stat') }}</h4>
          <span class="muted small">{{ $t('Base × (1 + aumentado) × más = total. Pulsa una fila para ver sus fuentes.') }}</span>
        </header>
        <table class="tbl stats">
          <thead><tr><th>{{ $t('Stat') }}</th><th>{{ $t('Base') }}</th><th>{{ $t('Aumentado') }}</th><th>{{ $t('Más') }}</th><th>{{ $t('Total') }}</th></tr></thead>
          <tbody>
            <template v-for="s in statRows" :key="s.stat">
              <tr :class="['srow', { open: openStat === s.stat }]" @click="openStat = openStat === s.stat ? null : s.stat">
                <td><ChevronRight class="chev" />{{ STAT_ES[s.stat] ?? s.stat }}</td>
                <td>{{ nf(s.base) }}</td>
                <td>{{ s.inc ? (s.inc > 0 ? '+' : '') + nf(s.inc) + ' %' : '—' }}</td>
                <td>× {{ nf(s.more, 2) }}</td>
                <td class="gold">{{ nf(s.total) }}</td>
              </tr>
              <tr v-if="openStat === s.stat" class="srcs">
                <td colspan="5">
                  <p v-if="!s.sources.length" class="muted small">{{ $t('Sin fuentes.') }}</p>
                  <div v-for="(x, i) in s.sources" :key="i" class="src">
                    <span :class="['ty', x.type]">{{ x.type === 'BASE' ? 'BASE' : x.type === 'INC' ? 'AUM.' : $t('MÁS') }}</span>
                    <span class="k">{{ srcLabel(x).kind }}</span>
                    <span class="n">{{ $gn(srcLabel(x).name) }}</span>
                    <b>{{ srcValue(x) }}</b>
                  </div>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </section>

      <!-- Defensa -->
      <section v-if="def" class="card">
        <header><h4>{{ $t('Defensa y mitigación') }}</h4></header>
        <div class="kpis">
          <div><span>{{ $t('Reserva efectiva (EHP)') }}</span><b class="gold">{{ nf(def.ehp) }}</b></div>
          <div><span>{{ $t('Golpe máx. físico') }}</span><b>{{ nf(def.maxPhys) }}</b></div>
          <div><span>{{ $t('Golpe máx. elemental') }}</span><b>{{ nf(def.maxEle) }}</b></div>
          <div><span>{{ $t('Golpe máx. de caos') }}</span><b>{{ nf(def.maxChaos) }}</b></div>
        </div>
        <div v-if="poolParts.length" class="pool">
          <div class="mix tall">
            <span v-for="p in poolParts" :key="p.k" :class="['seg', p.k]" :style="{ width: p.share + '%' }" />
          </div>
          <div class="legend">
            <span v-for="p in poolParts" :key="p.k"><i :class="['dot', p.k]" />{{ p.label }} <b>{{ nf(p.v) }}</b> <span class="muted">({{ nf(p.share) }} %)</span></span>
          </div>
        </div>
        <div class="mitig">
          <div><span>{{ $t('Reducción de daño físico') }}</span><b>{{ nf(def.pdr, 1) }} %</b></div>
          <div><span>{{ $t('Prob. de evadir') }}</span><b>{{ nf(def.evade, 1) }} %</b></div>
          <div><span>{{ $t('Prob. de desviar') }}</span><b>{{ nf(def.deflect, 1) }} %</b></div>
          <div><span>{{ $t('Bloqueo') }}</span><b>{{ nf(def.block, 1) }} %</b></div>
          <div><span>{{ $t('Bloqueo de hechizos') }}</span><b>{{ nf(def.spellBlock, 1) }} %</b></div>
        </div>
        <div class="res">
          <div v-for="r in resRows" :key="r.el" :class="['r', r.el]">
            <span>{{ r.label }}</span>
            <b>{{ nf(r.now) }} / {{ nf(r.max) }} %</b>
            <em :class="r.diff < 0 ? 'down' : r.diff > 0 ? 'up' : 'same'">{{ r.diff > 0 ? '+' : '' }}{{ nf(r.diff) }} %</em>
          </div>
        </div>
      </section>

      <!-- Curvas -->
      <section class="card">
        <header>
          <h4>{{ $t('Cómo escala con el nivel') }}</h4>
          <div class="seg-sw">
            <button :class="{ on: curve === 'gem' }" @click="curve = 'gem'">{{ $t('Gema principal{v}', { v: what?.gemName ? ` (${what.gemName})` : '' }) }}</button>
            <button :class="{ on: curve === 'char' }" @click="curve = 'char'">{{ $t('Personaje') }}</button>
          </div>
          <span v-if="whatBusy" class="muted small">{{ $t('Calculando…') }}</span>
        </header>
        <div v-if="points.length" class="bars">
          <div v-for="p in points" :key="p.level" :class="['bar', { now: p.now }]">
            <div class="val">{{ nf(p.dps) }}</div>
            <div class="col"><span :style="{ height: Math.max(3, p.h) + '%' }" /></div>
            <div :class="['d', cls(p.dDps)]">{{ p.now ? $t('ahora') : pct(p.dDps) }}</div>
            <div class="lv">{{ $t('Nv {level}', { level: p.level }) }}</div>
            <div v-if="curve === 'char'" :class="['d', 'ehp', cls(p.dEhp)]" :title="$t('Cambio de la reserva efectiva (EHP)')">{{ $t('EHP {v}', { v: p.now ? nf(p.ehp) : pct(p.dEhp) }) }}</div>
          </div>
        </div>
        <p v-else-if="!whatBusy" class="muted small">{{ $t('No hay gema principal que escalar.') }}</p>
        <p class="muted small">{{ curve === 'gem' ? $t('DPS si la gema principal estuviera a otro nivel (con +niveles de objetos, corrupción o gemas de nivel alto).') : $t('DPS y EHP si el personaje tuviera otro nivel, con el mismo equipo y árbol.') }}</p>
      </section>

      <!-- Escenarios -->
      <section class="card">
        <header>
          <h4>{{ $t('¿Y si…?') }}</h4>
          <span class="muted small">{{ $t('Cambia la configuración un momento y compara con lo que tienes ahora.') }}</span>
        </header>
        <div v-if="scenarios.length" class="scen">
          <div v-for="s in scenarios" :key="s.id" class="sc">
            <div class="txt"><b>{{ s.t }} <span v-if="s.same" class="tag">{{ $t('como ahora') }}</span></b><span class="muted small">{{ s.d }}</span></div>
            <div class="nums">
              <span>{{ $t('DPS') }} <b :class="cls(s.dDps)">{{ pct(s.dDps) }}</b> <span class="muted">({{ nf(s.dps) }})</span></span>
              <span>{{ $t('EHP') }} <b :class="cls(s.dEhp)">{{ pct(s.dEhp) }}</b></span>
            </div>
          </div>
        </div>
        <p v-else class="muted small">{{ whatBusy ? $t('Calculando…') : $t('Sin datos.') }}</p>
      </section>

      <!-- Cobertura -->
      <section v-if="cover" class="card">
        <header>
          <h4>{{ $t('Mods que entiende el motor') }}</h4>
          <span :class="['tag', cover.bad.length ? 'warn' : 'ok']">{{ cover.ok }}/{{ cover.total }} ({{ nf(cover.pc, 1) }} %)</span>
        </header>
        <p v-if="!cover.bad.length" class="muted small">{{ $t('Todos los mods de los objetos y del árbol cuentan en los cálculos.') }}</p>
        <template v-else>
          <p class="muted small">{{ $t('Estos mods no cuentan en los números de arriba: Path of Building aún no los modela.') }}</p>
          <div v-for="(b, i) in cover.bad" :key="i" class="bad"><span class="muted">{{ b.where }}</span> {{ b.line }}</div>
        </template>
      </section>

      <section v-if="hasGuide" class="card cmp">
        <span>{{ $t('¿Quieres compararla con la guía stat por stat?') }}</span>
        <button class="btn sm ghost" @click="pob.tab = 'compare'">{{ $t('Abrir «Guía vs tú» →') }}</button>
      </section>
    </template>
  </div>
</template>

<style scoped>
.cv { columns: 2 440px; column-gap: 10px; }
.card { padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; min-width: 0; break-inside: avoid; margin-bottom: 10px; }
.card.cmp { flex-direction: row; align-items: center; justify-content: space-between; flex-wrap: wrap; }
header { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
h4 { margin: 0; font-family: 'Fontin SmallCaps', var(--font); font-weight: normal; color: var(--gold-2); font-size: 15px; letter-spacing: 0.3px; }
.tag { font-size: 12px; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--line); color: var(--muted); }
.tag.ok { color: var(--good); border-color: rgba(120, 190, 120, 0.4); }
.tag.warn { color: #e0a84f; border-color: rgba(224, 168, 79, 0.45); }
.gold { color: var(--gold-2); }
.kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; }
.kpis > div { display: flex; flex-direction: column; padding: 6px 10px; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--line); }
.kpis span { color: var(--muted); font-size: 12px; }
.kpis b { font-family: var(--display); font-size: 18px; font-weight: normal; }
.mix { display: flex; height: 8px; border-radius: 999px; overflow: hidden; background: var(--bg-2); }
.mix.tall { height: 12px; }
.seg { height: 100%; }
.Physical { background: #c8c8c8; } .Lightning { background: #e8d34f; } .Cold { background: #5fa8e0; } .Fire { background: #e0703f; } .Chaos { background: #b061c9; }
.life { background: #c0392b; } .es { background: #6fb7d6; } .ward { background: #c9a24b; }
.dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; vertical-align: 1px; }
.tbl { width: 100%; border-collapse: collapse; font-family: 'Fontin', var(--font); font-size: 13px; }
.tbl th { text-align: right; color: var(--muted); font-weight: normal; font-size: 12px; padding: 3px 6px; border-bottom: 1px solid var(--line); }
.tbl td { text-align: right; padding: 4px 6px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); font-variant-numeric: tabular-nums; }
.tbl th:first-child, .tbl td:first-child { text-align: left; }
.stats .srow { cursor: pointer; }
.stats .srow:hover td { background: rgba(255, 255, 255, 0.02); }
.chev { width: 13px; height: 13px; vertical-align: -2px; margin-right: 4px; color: var(--muted); transition: transform 0.15s; }
.srow.open .chev { transform: rotate(90deg); color: var(--gold); }
.srcs td { text-align: left; background: rgba(0, 0, 0, 0.18); padding: 6px 10px 8px 24px; }
.src { display: flex; align-items: baseline; gap: 8px; padding: 2px 0; }
.src .ty { font-size: 10px; letter-spacing: 0.5px; padding: 0 5px; border-radius: 4px; border: 1px solid var(--line); color: var(--muted); min-width: 34px; text-align: center; }
.src .ty.INC { color: #8fb6e0; border-color: rgba(143, 182, 224, 0.35); }
.src .ty.MORE { color: #e0a84f; border-color: rgba(224, 168, 79, 0.4); }
.src .k { color: var(--muted); font-size: 12px; min-width: 120px; }
.src .n { flex: 1; min-width: 0; }
.src b { font-weight: 700; font-variant-numeric: tabular-nums; }
.pool { display: flex; flex-direction: column; gap: 6px; }
.legend { display: flex; gap: 14px; flex-wrap: wrap; font-size: 13px; }
.mitig { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 4px 14px; font-size: 13px; }
.mitig > div { display: flex; justify-content: space-between; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding: 2px 0; }
.mitig span { color: var(--muted); }
.res { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.res .r { display: flex; flex-direction: column; align-items: center; padding: 6px; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--line); font-size: 12px; }
.res .r span { color: var(--muted); }
.res .r b { font-size: 14px; }
em { font-style: normal; font-size: 12px; }
.up { color: var(--good); } .down { color: var(--bad); } .same { color: var(--muted); }
.seg-sw { display: flex; gap: 3px; padding: 3px; border-radius: 9px; background: var(--bg-2); border: 1px solid var(--line); }
.seg-sw button { background: transparent; border: 0; color: var(--muted); font: inherit; font-size: 13px; padding: 3px 10px; border-radius: 6px; cursor: pointer; }
.seg-sw button.on { background: var(--bg-4); color: var(--gold-2); box-shadow: inset 0 0 0 1px rgba(201, 162, 75, 0.35); }
.bars { display: flex; gap: 6px; align-items: stretch; }
.bar { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 3px; min-width: 0; padding: 4px 2px; border-radius: 8px; }
.bar.now { background: rgba(201, 162, 75, 0.08); box-shadow: inset 0 0 0 1px rgba(201, 162, 75, 0.35); }
.bar .val { font-size: 12px; font-variant-numeric: tabular-nums; }
.bar .col { height: 110px; width: 60%; display: flex; align-items: flex-end; }
.bar .col span { width: 100%; border-radius: 4px 4px 0 0; background: linear-gradient(180deg, var(--gold-2), rgba(201, 162, 75, 0.35)); }
.bar.now .col span { background: linear-gradient(180deg, #fff2c4, var(--gold)); }
.bar .d { font-size: 11px; }
.bar .lv { font-size: 12px; color: var(--muted); }
.bar .ehp { font-size: 10px; }
.scen { display: flex; flex-direction: column; gap: 6px; }
.sc { display: flex; align-items: center; gap: 10px; padding: 6px 10px; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--line); }
.sc .txt { flex: 1; display: flex; flex-direction: column; min-width: 0; font-family: 'Fontin', var(--font); }
.sc .nums { display: flex; flex-direction: column; align-items: flex-end; font-size: 13px; white-space: nowrap; }
.bad { font-size: 13px; font-family: 'Fontin', var(--font); padding: 2px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.03); }
</style>
