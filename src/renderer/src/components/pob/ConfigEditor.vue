<script setup lang="ts">
// Configuración de los cálculos (como la pestaña Configuration de PoB): contra qué enemigo,
// condiciones en combate, cargas… Solo aparecen las opciones que afectan a esta build.
import { computed, ref, watch } from 'vue'
import { Search } from 'lucide-vue-next'
import { api } from '../../store'
import { pob, type BuildSlot } from '../../pob/state'
import { applyEdit, editBusy } from '../../pob/edit'
import type { PobConfigOption, PobConfigSection, PobSummary } from '../../../../shared/pob'
import { tr } from '../../../../shared/i18n'

const props = defineProps<{ slot: BuildSlot; summary: PobSummary }>()

const sections = ref<PobConfigSection[]>([])
const error = ref('')
watch(
  () => pob[props.slot]?.xml,
  async (xml) => {
    if (!xml) return
    try {
      const r = await api.pob.configOptions(xml)
      if (pob[props.slot]?.xml === xml) sections.value = r
      error.value = ''
    } catch (e) {
      error.value = String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    }
  },
  { immediate: true },
)

const SECTION_ES: Record<string, string> = {
  General: 'General', 'Skill Options': tr('Opciones de habilidades'), 'When In Combat': tr('En combate'),
  'For Effective DPS': tr('Para el DPS efectivo'), 'Enemy Stats': tr('Enemigo'), 'Quest Rewards': tr('Recompensas de misiones'),
  'Custom Modifiers': tr('Modificadores propios'), 'Map Modifiers and Player Debuffs': tr('Mods de mapa y penalizaciones'),
}
const LABEL_ES: Record<string, string> = {
  'Elemental Resistance penalty': tr('Penalización de resistencias'),
  'Ailment calculation mode': tr('Cálculo de estados alterados'),
  'Cooldown calculation mode': tr('Cálculo de recargas'),
  'EHP calc unlucky': tr('EHP con mala suerte'),
  'Boosted calc mode': tr('Cálculo con potenciadores'),
  'Ignore Jewel Limits': tr('Ignorar límites de joyas'),
  'Are you Sprinting?': tr('¿Vas corriendo (sprint)?'),
  'Enemy Physical Damage Reduction': tr('Reducción de daño físico del enemigo'),
  'Enemy Armour': tr('Armadura del enemigo'),
  'Enemy Evasion': tr('Evasión del enemigo'),
  'Enemy Fire Resistance': tr('Resistencia al fuego del enemigo'),
  'Enemy Cold Resistance': tr('Resistencia al hielo del enemigo'),
  'Enemy Lightning Resistance': tr('Resistencia al rayo del enemigo'),
  'Enemy Chaos Resistance': tr('Resistencia al caos del enemigo'),
  'Enemy Block Chance': tr('Prob. de bloqueo del enemigo'),
  'Is the enemy a Boss?': tr('¿El enemigo es un jefe?'),
  'Enemy Level': tr('Nivel del enemigo'),
  'Are you always on Full Life?': tr('¿Siempre con la vida llena?'),
  'Are you always on Low Life?': tr('¿Siempre con poca vida?'),
  'Is the enemy Shocked?': tr('¿Enemigo electrocutado?'),
  'Is the enemy Ignited?': tr('¿Enemigo ardiendo?'),
  'Is the enemy Chilled?': tr('¿Enemigo helado?'),
  'Is the enemy Frozen?': tr('¿Enemigo congelado?'),
  'Is the enemy Poisoned?': tr('¿Enemigo envenenado?'),
  'Is the enemy Bleeding?': tr('¿Enemigo sangrando?'),
  'Is the enemy Blinded?': tr('¿Enemigo cegado?'),
  'Is the enemy Intimidated?': tr('¿Enemigo intimidado?'),
  'Is the enemy Unnerved?': tr('¿Enemigo acobardado?'),
  'Is the enemy Rare or Unique?': tr('¿Enemigo raro o único?'),
  'Have you Killed Recently?': tr('¿Has matado hace poco?'),
  'Have you been Hit Recently?': tr('¿Te han golpeado hace poco?'),
  'Are you Leeching?': tr('¿Estás robando vida/maná?'),
  'Are you Stationary?': tr('¿Estás quieto?'),
  'Are you Moving?': tr('¿Te estás moviendo?'),
  'Use Power Charges?': tr('¿Usar cargas de poder?'),
  'Use Frenzy Charges?': tr('¿Usar cargas de frenesí?'),
  'Use Endurance Charges?': tr('¿Usar cargas de aguante?'),
}
const CHARGE_ES: Record<string, string> = { Power: tr('poder'), Frenzy: tr('frenesí'), Endurance: tr('aguante') }
function label(o: PobConfigOption): string {
  const l = o.label
  if (LABEL_ES[l]) return LABEL_ES[l]
  let m = /^Do you use (Power|Frenzy|Endurance) Charges\?$/.exec(l)
  if (m) return tr('¿Usas cargas de {v}?', { v: CHARGE_ES[m[1]] })
  m = /^# of (Power|Frenzy|Endurance) Charges \(if not maximum\)$/.exec(l)
  if (m) return tr('Cargas de {v} (si no son el máximo)', { v: CHARGE_ES[m[1]] })
  m = /^Do you have (.+)\?$/.exec(l)
  if (m) return tr('¿Tienes {v}?', { v: m[1] })
  m = /^Are you (.+)\?$/.exec(l)
  if (m) return tr('¿Estás {v}?', { v: m[1] })
  m = /^Is the enemy (.+)\?$/.exec(l)
  if (m) return tr('¿El enemigo está {v}?', { v: m[1] })
  m = /^Have you (.+) Recently\?$/.exec(l)
  if (m) return tr('¿Has {v} hace poco?', { v: m[1] })
  return l
}

const q = ref('')
const shown = computed(() => {
  const t = q.value.trim().toLowerCase()
  return sections.value
    .map((s) => ({ ...s, title: SECTION_ES[s.name] ?? s.name, options: t ? s.options.filter((o) => o.label.toLowerCase().includes(t) || label(o).toLowerCase().includes(t)) : s.options }))
    .filter((s) => s.options.length)
})

const isNum = (o: PobConfigOption) => o.type !== 'check' && o.type !== 'list'
const checked = (o: PobConfigOption) => (o.value === undefined ? !!o.default : !!o.value)
const listValue = (o: PobConfigOption) => String(o.value ?? o.default ?? o.list?.[0]?.val ?? '')

async function set(o: PobConfigOption, value: boolean | number | string | null) {
  await applyEdit(props.slot, [{ op: 'config', var: o.var, value }])
}
function onList(o: PobConfigOption, e: Event) {
  const raw = (e.target as HTMLSelectElement).value
  const opt = o.list?.find((x) => String(x.val) === raw)
  if (opt) set(o, opt.val)
}
function onNum(o: PobConfigOption, e: Event) {
  const raw = (e.target as HTMLInputElement).value.trim()
  if (raw === '') return set(o, null)
  const v = Number(raw.replace(',', '.'))
  if (Number.isFinite(v)) set(o, o.type === 'float' ? v : Math.round(v))
}
</script>

<template>
  <div class="ce">
    <div class="top">
      <div class="search">
        <Search />
        <input v-model="q" :placeholder="$t('Buscar opción…')" />
      </div>
      <span class="muted small">{{ $t('Solo salen las opciones que cambian algo en esta build. Los nombres vienen de Path of Building.') }}</span>
      <span class="grow" />
      <span v-if="editBusy" class="muted small">{{ $t('Calculando…') }}</span>
    </div>
    <p v-if="error" class="error small">{{ error }}</p>
    <div class="secs">
      <section v-for="s in shown" :key="s.name">
        <h4>{{ s.title }}</h4>
        <div v-for="o in s.options" :key="o.var" class="opt" :title="o.tooltip ?? ''">
          <span class="lbl">{{ label(o) }}</span>
          <input v-if="o.type === 'check'" type="checkbox" :checked="checked(o)" @change="set(o, !checked(o))" />
          <select v-else-if="o.type === 'list'" :value="listValue(o)" @change="onList(o, $event)">
            <option v-for="it in o.list" :key="String(it.val)" :value="String(it.val)">{{ it.label }}</option>
          </select>
          <input v-else-if="isNum(o)" type="text" inputmode="decimal" class="num" :value="o.value ?? ''" :placeholder="String(o.placeholder ?? o.default ?? '')" @change="onNum(o, $event)" />
        </div>
      </section>
    </div>
    <p v-if="!shown.length && !error" class="muted">{{ $t('Cargando opciones…') }}</p>
  </div>
</template>

<style scoped>
.ce { display: flex; flex-direction: column; gap: 10px; }
.top { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.search { display: flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--line); }
.search svg { width: 14px; height: 14px; color: var(--muted); }
.search input { background: transparent; border: 0; outline: none; color: var(--text); font: inherit; width: 200px; padding: 2px 0; }
.secs { columns: 2 380px; column-gap: 12px; }
section { break-inside: avoid; margin-bottom: 12px; padding: 10px 12px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); }
h4 { margin: 0 0 6px; font-family: 'Fontin SmallCaps', var(--font); font-weight: normal; color: var(--gold); font-size: 14px; }
.opt { display: flex; align-items: center; gap: 10px; padding: 3px 0; font-family: 'Fontin', var(--font); font-size: 13px; }
.opt + .opt { border-top: 1px solid rgba(255, 255, 255, 0.03); }
.lbl { flex: 1; min-width: 0; }
.opt select { max-width: 190px; }
.num { width: 80px; }
</style>
