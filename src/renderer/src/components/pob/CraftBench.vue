<script setup lang="ts">
// Banco de crafteo de raros: eliges base, nivel de objeto y hasta 3 prefijos y 3 sufijos con su
// tier y su tirada. Genera el texto del objeto (el padre lo prueba en la build con PoB y lo equipa).
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { Download, RotateCcw, X } from 'lucide-vue-next'
import { craftDb, loadCraftDb } from '../../pob/craftDb'
import { importItem, modTier, type CraftMod } from '../../../../shared/craft'
import { parseItem } from '../../../../shared/itemParser'
import type { PobItem } from '../../../../shared/pob'
import { tr } from '../../../../shared/i18n'

const props = defineProps<{ slotName: string; current: PobItem | null }>()
const emit = defineEmits<{ text: [t: string] }>()

const error = ref('')
onMounted(() => loadCraftDb().catch((e) => (error.value = String(e instanceof Error ? e.message : e))))

const WEAPONS = ['Bow', 'Crossbow', 'Wand', 'Staff', 'Sceptre', 'One Hand Mace', 'Two Hand Mace', 'Spear', 'Flail', 'Talisman', 'One Hand Sword', 'Two Hand Sword', 'One Hand Axe', 'Two Hand Axe', 'Dagger', 'Claw']
const OFFHAND = ['Shield', 'Buckler', 'Focus', 'Quiver', 'Wand', 'Sceptre', 'One Hand Mace', 'Spear', 'Flail', 'One Hand Sword', 'One Hand Axe', 'Dagger', 'Claw']
const TYPE_ES: Record<string, string> = {
  Amulet: tr('Amuleto'), Ring: tr('Anillo'), Belt: tr('Cinturón'), 'Body Armour': tr('Armadura corporal'), Helmet: tr('Casco'), Gloves: tr('Guantes'), Boots: tr('Botas'),
  Shield: tr('Escudo'), Buckler: tr('Rodela'), Focus: tr('Foco'), Quiver: tr('Carcaj'), Bow: tr('Arco'), Crossbow: tr('Ballesta'), Wand: tr('Varita'), Staff: tr('Bastón'),
  Sceptre: tr('Cetro'), 'One Hand Sword': tr('Espada 1M'), 'Two Hand Sword': tr('Espada 2M'), 'One Hand Axe': tr('Hacha 1M'), 'Two Hand Axe': tr('Hacha 2M'),
  'One Hand Mace': tr('Maza 1M'), 'Two Hand Mace': tr('Maza 2M'), Spear: tr('Lanza'), Flail: tr('Mayal'), Claw: tr('Garra'), Dagger: tr('Daga'), Talisman: tr('Talismán'),
}
const typesForSlot = computed(() => {
  const s = props.slotName
  if (s === 'Weapon 1') return WEAPONS
  if (s === 'Weapon 2') return OFFHAND
  if (/^Ring/.test(s)) return ['Ring']
  return [s]
})

interface Pick { group: string; id: string; roll: number }
const st = reactive({ type: '', base: '', ilvl: 82, name: 'Objeto Crafteado', P: [] as Pick[], S: [] as Pick[] })

function reset() {
  const cur = props.current
  st.type = cur?.type && typesForSlot.value.includes(cur.type) ? cur.type : typesForSlot.value[0]
  st.base = ''
  st.P = []
  st.S = []
}
watch(() => props.slotName, reset, { immediate: true })

const bases = computed(() => {
  const db = craftDb.value
  if (!db) return []
  return db.data.bases.filter((b) => b.type === st.type).sort((a, b) => b.lvl - a.lvl || a.name.localeCompare(b.name))
})
watch(bases, (list) => {
  if (!list.some((b) => b.name === st.base)) {
    const cur = props.current?.base
    st.base = list.find((b) => b.name === cur)?.name ?? list[0]?.name ?? ''
  }
}, { immediate: true })
watch(() => st.base, () => {
  // Quita los mods que no pueden salir en la base nueva.
  const db = craftDb.value
  if (!db) return
  const ok = new Set(db.pool(st.base).map((m) => m.id))
  st.P = st.P.filter((p) => ok.has(p.id))
  st.S = st.S.filter((p) => ok.has(p.id))
})

const baseInfo = computed(() => craftDb.value?.bases.get(st.base) ?? null)
const RANGE = /\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g
const generic = (lines: string[]) => lines.map((l) => l.replace(RANGE, '#')).join(' / ')

/** Grupos de mods de un lado: nombre genérico y sus tiers (T1 primero). */
const groups = computed(() => {
  const db = craftDb.value
  const out = { P: [] as { group: string; label: string; tiers: CraftMod[] }[], S: [] as { group: string; label: string; tiers: CraftMod[] }[] }
  if (!db || !st.base) return out
  const by = new Map<string, CraftMod[]>()
  for (const m of db.pool(st.base)) {
    const k = m.t + '|' + m.group
    by.set(k, [...(by.get(k) ?? []), m])
  }
  for (const [k, list] of by) {
    list.sort((a, b) => b.lvl - a.lvl)
    const t = k[0] as 'P' | 'S'
    out[t].push({ group: list[0].group, label: generic(list[0].lines), tiers: list })
  }
  out.P.sort((a, b) => a.label.localeCompare(b.label))
  out.S.sort((a, b) => a.label.localeCompare(b.label))
  return out
})
const groupOf = (t: 'P' | 'S', g: string) => groups.value[t].find((x) => x.group === g)
const free = (t: 'P' | 'S', keep?: string) => groups.value[t].filter((g) => g.group === keep || ![...st.P, ...st.S].some((p) => p.group === g.group))

function add(t: 'P' | 'S', e: Event) {
  const g = groupOf(t, (e.target as HTMLSelectElement).value)
  ;(e.target as HTMLSelectElement).value = ''
  if (!g) return
  // El mejor tier que permite el nivel de objeto.
  const tier = g.tiers.find((m) => m.lvl <= st.ilvl) ?? g.tiers[g.tiers.length - 1]
  st[t].push({ group: g.group, id: tier.id, roll: 100 })
}
const remove = (t: 'P' | 'S', i: number) => st[t].splice(i, 1)
const modOf = (id: string) => craftDb.value?.mods.get(id)
const tierN = (p: Pick) => {
  const m = modOf(p.id)
  return m && craftDb.value ? modTier(craftDb.value, st.base, { id: m.id, group: m.group, t: m.t, lvl: m.lvl, lines: m.lines, values: [] }) : 0
}

function rolled(lines: string[], roll: number): string[] {
  const f = roll / 100
  return lines.map((l) =>
    l.replace(RANGE, (_, a: string, b: string) => {
      const x = Number(a), y = Number(b)
      const dec = Math.max((a.split('.')[1] ?? '').length, (b.split('.')[1] ?? '').length)
      const v = x + (y - x) * f
      return dec ? v.toFixed(dec) : String(Math.round(v))
    }),
  )
}
const lineText = (p: Pick) => rolled(modOf(p.id)?.lines ?? [], p.roll).join(' / ')

const text = computed(() => {
  const b = baseInfo.value
  if (!b) return ''
  const lines = ['Rarity: Rare', st.name || 'Objeto Crafteado', b.name, `Item Level: ${st.ilvl}`]
  const imp = b.implicit ? b.implicit.split('\n') : []
  lines.push(`Implicits: ${imp.length}`, ...imp)
  for (const p of [...st.P, ...st.S]) lines.push(...rolled(modOf(p.id)?.lines ?? [], p.roll))
  return lines.join('\n')
})
watch(text, (t) => t && emit('text', t), { immediate: true })

const allRoll = ref(100)
function setAll() {
  for (const p of [...st.P, ...st.S]) p.roll = allRoll.value
}

// ---------- cargar el objeto equipado ----------
const loadMsg = ref('')
function loadEquipped() {
  loadMsg.value = ''
  const db = craftDb.value
  const cur = props.current
  if (!db || !cur) return
  try {
    const r = importItem(db, parseItem(cur.raw))
    const b = db.bases.get(r.item.base)
    if (b) {
      st.type = b.type
      st.base = b.name
    }
    st.ilvl = r.item.ilvl || st.ilvl
    st.name = cur.title || cur.name || st.name
    const picks = (t: 'P' | 'S') =>
      r.item.mods.filter((m) => m.t === t && !m.unrevealed).map((m) => {
        const ranges = [...m.lines.join(' ').matchAll(RANGE)].map((x) => [Number(x[1]), Number(x[2])])
        const v = m.values[0]
        const roll = ranges[0] && v != null && ranges[0][1] !== ranges[0][0] ? Math.round(((v - ranges[0][0]) / (ranges[0][1] - ranges[0][0])) * 100) : 100
        return { group: m.group, id: m.id, roll: Math.max(0, Math.min(100, roll)) }
      })
    // Esperar a que el cambio de base no borre los mods.
    setTimeout(() => {
      st.P = picks('P')
      st.S = picks('S')
    })
    if (r.unknown.length) loadMsg.value = tr('No reconozco {length} línea{v} (implícitos, runas o mods especiales): no se copian.', { length: r.unknown.length, v: r.unknown.length > 1 ? 's' : '' })
  } catch (e) {
    loadMsg.value = String(e instanceof Error ? e.message : e)
  }
}
</script>

<template>
  <div class="bench">
    <p v-if="error" class="error small">{{ error }}</p>
    <p v-else-if="!craftDb" class="muted small">{{ $t('Cargando mods…') }}</p>
    <template v-else>
      <div class="row">
        <label class="fld">{{ $t('Tipo') }}
          <select v-model="st.type"><option v-for="t in typesForSlot" :key="t" :value="t">{{ TYPE_ES[t] ?? t }}</option></select>
        </label>
        <label class="fld grow">{{ $t('Base') }}
          <select v-model="st.base"><option v-for="b in bases" :key="b.name" :value="b.name">{{ $t('{name} (nv {lvl})', { name: $gn(b.name), lvl: b.lvl }) }}</option></select>
        </label>
        <label class="fld">{{ $t('Nivel de objeto') }} <input v-model.number="st.ilvl" type="number" min="1" max="100" class="num" /></label>
      </div>
      <div class="row">
        <label class="fld grow">{{ $t('Nombre') }} <input v-model="st.name" /></label>
        <button v-if="current && current.rarity !== 'UNIQUE'" class="btn sm ghost" :title="$t('Copia la base y los mods del objeto que llevas')" @click="loadEquipped"><Download />{{ $t('Cargar el equipado') }}</button>
        <button class="btn sm ghost" @click="reset"><RotateCcw />{{ $t('Vaciar') }}</button>
      </div>
      <p v-if="baseInfo?.implicit" class="impl muted small">{{ $t('Implícito: {v}', { v: baseInfo.implicit.replace(/\n/g, ' / ') }) }}</p>
      <p v-if="loadMsg" class="muted small">{{ loadMsg }}</p>

      <div v-for="t in (['P', 'S'] as const)" :key="t" class="side">
        <div class="sh">
          <b>{{ t === 'P' ? $t('Prefijos') : $t('Sufijos') }}</b>
          <span class="muted small">{{ st[t].length }}/3</span>
        </div>
        <div v-for="(p, i) in st[t]" :key="p.group" class="mod">
          <div class="mtop">
            <select v-model="p.id" class="tier" :title="$t('Tier (T1 es el mejor)')">
              <option v-for="(m, k) in groupOf(t, p.group)?.tiers ?? []" :key="m.id" :value="m.id" :disabled="m.lvl > st.ilvl">
                {{ $t('T{v} · nv {lvl}{v2}', { v: k + 1, lvl: m.lvl, v2: m.lvl > st.ilvl ? $t(' (ilvl bajo)') : '' }) }}
              </option>
            </select>
            <span class="txt">{{ lineText(p) }}</span>
            <button class="x" :title="$t('Quitar')" @click="remove(t, i)"><X /></button>
          </div>
          <div class="mbot">
            <span class="muted small">{{ $t('T{v} · tirada', { v: tierN(p) }) }}</span>
            <input v-model.number="p.roll" type="range" min="0" max="100" step="5" />
            <span class="small">{{ p.roll }} %</span>
          </div>
        </div>
        <select v-if="st[t].length < 3" class="addsel" value="" @change="add(t, $event)">
          <option value="" disabled>{{ t === 'P' ? $t('Añadir prefijo…') : $t('Añadir sufijo…') }}</option>
          <option v-for="g in free(t)" :key="g.group" :value="g.group">{{ g.label }}</option>
        </select>
      </div>

      <div class="row">
        <span class="muted small">{{ $t('Todas las tiradas') }}</span>
        <input v-model.number="allRoll" type="range" min="0" max="100" step="5" @change="setAll" />
        <span class="small">{{ allRoll }} %</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
.bench { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); }
.row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.fld { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 13px; }
.fld.grow { flex: 1; min-width: 200px; }
.fld.grow select, .fld.grow input { flex: 1; min-width: 0; }
.num { width: 64px; }
.impl { margin: 0; font-family: 'Fontin', var(--font); }
.side { display: flex; flex-direction: column; gap: 5px; }
.sh { display: flex; align-items: baseline; gap: 8px; }
.sh b { font-family: 'Fontin SmallCaps', var(--font); font-weight: normal; color: var(--gold); font-size: 14px; }
.mod { padding: 6px 8px; border-radius: 8px; background: var(--bg-3, rgba(0, 0, 0, 0.2)); border: 1px solid var(--line); display: flex; flex-direction: column; gap: 4px; }
.mtop { display: flex; align-items: center; gap: 8px; }
.tier { width: 150px; flex: none; }
.txt { flex: 1; min-width: 0; color: #8888ff; font-family: 'Fontin', var(--font); font-size: 13.5px; }
.x { background: transparent; border: 0; color: var(--muted); cursor: pointer; padding: 2px; }
.x:hover { color: var(--bad); }
.x svg { width: 14px; height: 14px; }
.mbot { display: flex; align-items: center; gap: 8px; }
.mbot input, .row input[type='range'] { flex: 1; max-width: 260px; accent-color: var(--gold); }
.addsel { max-width: 100%; color: var(--muted); }
.btn svg { width: 14px; height: 14px; }
</style>
