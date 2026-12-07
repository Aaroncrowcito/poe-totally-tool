<script setup lang="ts">
// Generadores de regex para la búsqueda del stash y del vendedor (vendedor, waystones,
// tablets, reliquias y objetos), con datos sacados de los archivos del juego.
import { computed, ref, watch } from 'vue'
import { Copy, RotateCcw, Save } from 'lucide-vue-next'
import { api, mode, state, uid, updateSettings } from '../store'
import { buildRegex } from '../../../shared/regex'
import { REGEX_LIMIT } from '../../../shared/regexGen'
import {
  buildItem, buildRelic, buildTablet, buildVendor, buildWaystone, similarBases, VENDOR_GROUPS, type Rarity,
} from '../../../shared/regexBuilders'
import type { RegexPreset } from '../../../shared/settings'
import ModList from '../components/regex/ModList.vue'
import { DATA, resetTab, rx, type RegexTab } from '../regex/state'
import { tr } from '../../../shared/i18n'
import { locale } from '../i18n'

const TABS: { id: RegexTab; label: string; en: string }[] = [
  { id: 'vendor', label: 'Vendedor', en: 'Vendor' },
  { id: 'waystone', label: 'Waystones', en: 'Waystones' },
  { id: 'tablet', label: 'Tablets', en: 'Tablets' },
  { id: 'relic', label: 'Reliquias', en: 'Relics' },
  { id: 'item', label: 'Objetos', en: 'Items' },
  { id: 'saved', label: 'Guardados', en: 'Saved' },
]
const d = computed(() => DATA[rx.lang])
/** Texto de la interfaz en el idioma elegido (el mismo que el del juego). */
// Textos de la pantalla en el idioma de la app (las búsquedas, en el del juego: rx.lang).
const L = (es: string, en: string) => (locale.value === 'en' ? en : es)
const tabLabel = (t: { label: string; en: string }) => L(t.label, t.en)

// --- búsqueda manual (pestaña Guardados) ---
const include = ref('')
const exclude = ref('')
const split = (s: string) => s.split(/[,\n]/).map((t) => t.trim()).filter(Boolean)
const manual = computed(() => buildRegex({ include: split(include.value), exclude: split(exclude.value), numeric: [] }))

const result = computed(() => {
  switch (rx.tab) {
    case 'vendor': return buildVendor(d.value, rx.vendor)
    case 'waystone': return buildWaystone(d.value, rx.waystone)
    case 'tablet': return buildTablet(d.value, rx.tablet)
    case 'relic': return buildRelic(d.value, rx.relic)
    case 'item': return buildItem(d.value, rx.item)
    default: return manual.value
  }
})
const tooLong = computed(() => result.value.length > REGEX_LIMIT)

const copied = ref(false)
async function copy(text: string) {
  if (!text) return
  await navigator.clipboard.writeText(text)
  copied.value = true
  setTimeout(() => (copied.value = false), 1200)
}
watch(result, (r) => rx.autoCopy && r && copy(r))

// --- presets guardados ---
const presets = computed(() => state.settings!.regexPresets)
const newName = ref('')
const naming = ref(false)
function save() {
  if (!result.value) return
  const name = newName.value.trim() || tabLabel(TABS.find((t) => t.id === rx.tab)!)
  const preset: RegexPreset = { id: uid(), name, regex: result.value }
  updateSettings({ regexPresets: [...presets.value, preset] })
  newName.value = ''
  naming.value = false
}
function removePreset(id: string) {
  updateSettings({ regexPresets: presets.value.filter((p) => p.id !== id) })
}
function setHotkey(p: RegexPreset, hotkey: string) {
  updateSettings({ regexPresets: presets.value.map((x) => (x.id === p.id ? { ...x, hotkey: hotkey.trim() || undefined } : x)) })
}
function setPresetRegex(p: RegexPreset, regex: string) {
  updateSettings({ regexPresets: presets.value.map((x) => (x.id === p.id ? { ...x, regex } : x)) })
}

// --- utilidades de la interfaz ---
const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])
const num = (e: Event) => {
  const v = (e.target as HTMLInputElement).value
  return v === '' ? null : Math.max(0, Number(v))
}
const rarityLabel = (r: Rarity) => d.value.strings[r] ?? r

const waystoneSorted = computed(() => d.value.waystone)
const tabletMods = computed(() =>
  rx.tablet.types.length ? d.value.tablet.filter((m) => !m.types || m.types.some((t) => rx.tablet.types.includes(t))) : d.value.tablet,
)
const relicPrefixes = computed(() => d.value.relic.filter((m) => m.gen === 'prefix'))
const relicSuffixes = computed(() => d.value.relic.filter((m) => m.gen === 'suffix'))
const TABLET_LABEL: Record<string, [string, string]> = {
  irradiated: ['Irradiada', 'Irradiated'], ritual: ['Ritual', 'Ritual'], delirium: ['Delirio', 'Delirium'],
  breach: ['Brecha', 'Breach'], abyss: ['Abismo', 'Abyss'], temple: ['Templo', 'Temple'],
  overseer: ['Supervisor', 'Overseer'], expedition: [tr('Expedición'), 'Expedition'],
}
const tabletLabel = (id: string, name: string) => (TABLET_LABEL[id] ? L(...TABLET_LABEL[id]) : name)

// Objetos: buscador de bases.
const baseQuery = ref('')
const baseMatches = computed(() => {
  const q = baseQuery.value.trim().toLowerCase()
  if (q.length < 2) return []
  return d.value.bases.filter((b) => b.name.toLowerCase().includes(q) && !rx.item.bases.includes(b.name)).slice(0, 12)
})
const className = (id: string) => d.value.itemClasses.find((c) => c.id === id)?.name ?? id
const similarCount = computed(() => similarBases(d.value, rx.item.bases).length)
</script>

<template>
  <div class="regex">
    <div class="head">
      <h2>{{ $t('Regex') }}</h2>
      <div class="tabs">
        <button v-for="t in TABS" :key="t.id" :class="{ on: rx.tab === t.id }" @click="rx.tab = t.id">{{ tabLabel(t) }}</button>
      </div>
      <span class="grow"></span>
      <label class="lang" :title="L('Idioma en el que juegas: la búsqueda tiene que coincidir con el texto del juego', 'Your game language: the search must match the game text')">
        {{ L('Idioma del juego', 'Game language') }}
        <select v-model="rx.lang">
          <option value="en">{{ $t('English') }}</option>
          <option value="es">{{ $t('Español') }}</option>
        </select>
      </label>
    </div>

    <!-- Barra del resultado -->
    <div :class="['resultbar', { bad: tooLong }]">
      <input class="out" :value="result" readonly :placeholder="L('Elige opciones abajo para generar la búsqueda', 'Pick options below to build the search')" @focus="($event.target as HTMLInputElement).select()" />
      <span :class="['len', { bad: tooLong }]">{{ result.length }} / {{ REGEX_LIMIT }}</span>
      <button class="btn primary" :disabled="!result" @click="copy(result)"><Copy />{{ copied ? L('¡Copiado!', 'Copied!') : L('Copiar', 'Copy') }}</button>
      <button v-if="mode === 'overlay'" class="btn" :disabled="!result" @click="api.pasteRegex(result)">{{ L('Pegar en el alijo', 'Paste in stash') }}</button>
      <template v-if="rx.tab !== 'saved'">
        <template v-if="naming">
          <input v-model="newName" class="name" :placeholder="L('Nombre', 'Name')" @keydown.enter="save" />
          <button class="btn" :disabled="!result" @click="save">{{ L('Guardar', 'Save') }}</button>
        </template>
        <button v-else class="btn ghost icon" :title="L('Guardar en Guardados (con atajo opcional)', 'Save to Saved (optional hotkey)')" :disabled="!result" @click="naming = true"><Save /></button>
        <button class="btn ghost icon" :title="L('Reiniciar esta pestaña', 'Reset this tab')" @click="resetTab(rx.tab)"><RotateCcw /></button>
      </template>
    </div>
    <div class="row opts">
      <label class="row"><input v-model="rx.autoCopy" type="checkbox" /> {{ L('Copiar automáticamente', 'Copy automatically') }}</label>
      <span v-if="tooLong" class="error small">{{ L($t('Pasa del límite del juego ({REGEX_LIMIT} caracteres): quita opciones o activa el redondeo.', { REGEX_LIMIT }), `Over the game limit (${REGEX_LIMIT} characters): remove options or turn on rounding.`) }}</span>
    </div>

    <!-- ===== Vendedor ===== -->
    <section v-if="rx.tab === 'vendor'">
      <p class="muted small">{{ L('Resalta en la tienda del vendedor los objetos que tengan cualquiera de las propiedades elegidas.', 'Highlights vendor items that have any of the chosen properties.') }}</p>
      <div class="cols">
        <div v-for="g in VENDOR_GROUPS" :key="g.title" class="box">
          <h3>{{ L(g.title, g.en) }}</h3>
          <label v-for="it in g.items" :key="it.id" class="check">
            <input type="checkbox" :checked="rx.vendor.picked.includes(it.id)" @change="rx.vendor.picked = toggle(rx.vendor.picked, it.id)" />
            {{ L(it.label, it.en) }}
          </label>
        </div>
        <div class="box">
          <h3>{{ L('Velocidad de movimiento', 'Movement speed') }}</h3>
          <label v-for="v in [10, 15, 20, 25, 30]" :key="v" class="check">
            <input type="radio" name="ms" :checked="rx.vendor.movement === v" @click="rx.vendor.movement = rx.vendor.movement === v ? null : v" />
            {{ v }}% {{ L('o más', 'or more') }}
          </label>
        </div>
        <div class="box">
          <h3>{{ L('Niveles', 'Levels') }}</h3>
          <div class="pair"><span>{{ L('Nivel de objeto', 'Item level') }}</span><input type="number" :placeholder="L('mín', 'min')" :value="rx.vendor.ilvlMin ?? ''" @input="rx.vendor.ilvlMin = num($event)" /><input type="number" :placeholder="L('máx', 'max')" :value="rx.vendor.ilvlMax ?? ''" @input="rx.vendor.ilvlMax = num($event)" /></div>
          <div class="pair"><span>{{ L('Nivel requerido', 'Required level') }}</span><input type="number" :placeholder="L('mín', 'min')" :value="rx.vendor.clvlMin ?? ''" @input="rx.vendor.clvlMin = num($event)" /><input type="number" :placeholder="L('máx', 'max')" :value="rx.vendor.clvlMax ?? ''" @input="rx.vendor.clvlMax = num($event)" /></div>
          <h3>{{ L('Rareza', 'Rarity') }}</h3>
          <label v-for="r in (['rare', 'magic', 'normal'] as Rarity[])" :key="r" class="check">
            <input type="checkbox" :checked="rx.vendor.rarity.includes(r)" @change="rx.vendor.rarity = toggle(rx.vendor.rarity, r) as Rarity[]" />
            {{ rarityLabel(r) }}
          </label>
        </div>
      </div>
      <h3>{{ L('Tipo de objeto', 'Item class') }}</h3>
      <div class="chips">
        <button
          v-for="c in d.itemClasses"
          :key="c.id"
          :class="['pill', { on: rx.vendor.classes.includes(c.id) }]"
          @click="rx.vendor.classes = toggle(rx.vendor.classes, c.id)"
        >{{ c.name }}</button>
      </div>
    </section>

    <!-- ===== Waystones ===== -->
    <section v-else-if="rx.tab === 'waystone'">
      <div class="cols">
        <div class="box">
          <h3>{{ L('Botín y monstruos (mínimo)', 'Loot and monsters (minimum)') }}</h3>
          <div class="pair"><span>{{ d.strings.itemRarity }}</span><input type="number" placeholder="%" :value="rx.waystone.itemRarity ?? ''" @input="rx.waystone.itemRarity = num($event)" /></div>
          <div class="pair"><span>{{ d.strings.packSize }}</span><input type="number" placeholder="%" :value="rx.waystone.packSize ?? ''" @input="rx.waystone.packSize = num($event)" /></div>
          <div class="pair"><span>{{ d.strings.monsterRarity }}</span><input type="number" placeholder="%" :value="rx.waystone.monsterRarity ?? ''" @input="rx.waystone.monsterRarity = num($event)" /></div>
          <div class="pair"><span>{{ d.strings.monsterEffectiveness }}</span><input type="number" placeholder="%" :value="rx.waystone.effectiveness ?? ''" @input="rx.waystone.effectiveness = num($event)" /></div>
          <div class="pair"><span>{{ d.strings.waystoneDropChance }}</span><input type="number" placeholder="%" :value="rx.waystone.dropChance ?? ''" @input="rx.waystone.dropChance = num($event)" /></div>
          <label class="check"><input v-model="rx.waystone.round" type="checkbox" /> {{ L('Redondear a la decena (ahorra caracteres)', 'Round down to tens (saves characters)') }}</label>
        </div>
        <div class="box">
          <h3>{{ L('Grado', 'Tier') }}</h3>
          <div class="pair"><span>{{ d.strings.waystoneTier }}</span><input type="number" min="1" max="16" :placeholder="L('mín', 'min')" :value="rx.waystone.tierMin ?? ''" @input="rx.waystone.tierMin = num($event)" /><input type="number" min="1" max="16" :placeholder="L('máx', 'max')" :value="rx.waystone.tierMax ?? ''" @input="rx.waystone.tierMax = num($event)" /></div>
          <h3>{{ L('Rareza', 'Rarity') }}</h3>
          <label v-for="r in (['rare', 'magic', 'normal'] as Rarity[])" :key="r" class="check">
            <input type="checkbox" :checked="rx.waystone.rarity.includes(r)" @change="rx.waystone.rarity = toggle(rx.waystone.rarity, r) as Rarity[]" />
            {{ rarityLabel(r) }}
          </label>
          <h3>{{ L('Estado', 'State') }}</h3>
          <div class="seg">
            <button :class="{ on: rx.waystone.corrupted === 'any' }" @click="rx.waystone.corrupted = 'any'">{{ L('Todas', 'All') }}</button>
            <button :class="{ on: rx.waystone.corrupted === 'no' }" @click="rx.waystone.corrupted = 'no'">{{ L('Sin corromper', 'Not corrupted') }}</button>
            <button :class="{ on: rx.waystone.corrupted === 'yes' }" @click="rx.waystone.corrupted = 'yes'">{{ L('Corruptas', 'Corrupted') }}</button>
          </div>
          <div class="pair" style="margin-top: 8px"><span>{{ L('Delirio mínimo', 'Minimum delirium') }}</span><input type="number" placeholder="%" :value="rx.waystone.delirious ?? ''" @input="rx.waystone.delirious = num($event)" /></div>
        </div>
      </div>
      <div class="row modes">
        <h3 class="grow">{{ $t('Mods') }} <span class="muted small">{{ L('✓ los quiero · ✕ los evito', '✓ want · ✕ avoid') }}</span></h3>
        <span class="muted small">{{ L('Si quiero varios:', 'If I want several:') }}</span>
        <div class="seg">
          <button :class="{ on: rx.waystone.wantMode === 'any' }" @click="rx.waystone.wantMode = 'any'">{{ L('Cualquiera', 'Any') }}</button>
          <button :class="{ on: rx.waystone.wantMode === 'all' }" @click="rx.waystone.wantMode = 'all'">{{ L('Todos', 'All') }}</button>
        </div>
      </div>
      <ModList :lang="rx.lang" v-model:want="rx.waystone.want" v-model:avoid="rx.waystone.avoid" :mods="waystoneSorted" />
    </section>

    <!-- ===== Tablets ===== -->
    <section v-else-if="rx.tab === 'tablet'">
      <div class="cols">
        <div class="box wide">
          <h3>{{ L('Tipo de tablilla', 'Tablet type') }}</h3>
          <div class="chips">
            <button
              v-for="(name, id) in d.tabletTypes"
              :key="id"
              :class="['pill', { on: rx.tablet.types.includes(id) }]"
              :title="name"
              @click="rx.tablet.types = toggle(rx.tablet.types, id)"
            >{{ tabletLabel(id, name) }}</button>
          </div>
        </div>
        <div class="box">
          <h3>{{ L('Rareza', 'Rarity') }}</h3>
          <label v-for="r in (['rare', 'magic', 'normal'] as Rarity[])" :key="r" class="check">
            <input type="checkbox" :checked="rx.tablet.rarity.includes(r)" @change="rx.tablet.rarity = toggle(rx.tablet.rarity, r) as Rarity[]" />
            {{ rarityLabel(r) }}
          </label>
          <div class="pair" style="margin-top: 8px"><span>{{ L('Usos restantes mín.', 'Min. uses remaining') }}</span><input type="number" min="1" :value="rx.tablet.minUses ?? ''" @input="rx.tablet.minUses = num($event)" /></div>
        </div>
      </div>
      <div class="row modes">
        <h3 class="grow">{{ $t('Mods') }}</h3>
        <span class="muted small">{{ L('Si eliges varios:', 'If you pick several:') }}</span>
        <div class="seg">
          <button :class="{ on: rx.tablet.wantMode === 'any' }" @click="rx.tablet.wantMode = 'any'">{{ L('Cualquiera', 'Any') }}</button>
          <button :class="{ on: rx.tablet.wantMode === 'all' }" @click="rx.tablet.wantMode = 'all'">{{ L('Todos', 'All') }}</button>
        </div>
      </div>
      <ModList :lang="rx.lang" v-model:want="rx.tablet.want" :mods="tabletMods" />
    </section>

    <!-- ===== Reliquias ===== -->
    <section v-else-if="rx.tab === 'relic'">
      <p class="muted small">{{ L('Reliquias de las Pruebas de Sekhema. Prefijos y sufijos se combinan: la reliquia debe cumplir los dos grupos.', 'Relics from the Trial of the Sekhemas. Prefixes and suffixes combine: the relic must match both groups.') }}</p>
      <div class="cols two">
        <div>
          <div class="row modes">
            <h3 class="grow">{{ L('Prefijos', 'Prefixes') }}</h3>
            <div class="seg">
              <button :class="{ on: rx.relic.prefixMode === 'any' }" @click="rx.relic.prefixMode = 'any'">{{ L('Cualquiera', 'Any') }}</button>
              <button :class="{ on: rx.relic.prefixMode === 'all' }" @click="rx.relic.prefixMode = 'all'">{{ L('Todos', 'All') }}</button>
            </div>
          </div>
          <ModList :lang="rx.lang" v-model:want="rx.relic.prefixes" :mods="relicPrefixes" />
        </div>
        <div>
          <div class="row modes">
            <h3 class="grow">{{ L('Sufijos', 'Suffixes') }}</h3>
            <div class="seg">
              <button :class="{ on: rx.relic.suffixMode === 'any' }" @click="rx.relic.suffixMode = 'any'">{{ L('Cualquiera', 'Any') }}</button>
              <button :class="{ on: rx.relic.suffixMode === 'all' }" @click="rx.relic.suffixMode = 'all'">{{ L('Todos', 'All') }}</button>
            </div>
          </div>
          <ModList :lang="rx.lang" v-model:want="rx.relic.suffixes" :mods="relicSuffixes" />
        </div>
      </div>
    </section>

    <!-- ===== Objetos ===== -->
    <section v-else-if="rx.tab === 'item'">
      <p class="muted small">{{ L('Busca objetos de una base concreta (p. ej. para craftear o vender).', 'Finds items of a specific base (e.g. to craft or sell).') }}</p>
      <div class="cols">
        <div class="box wide">
          <h3>{{ $t('Bases') }}</h3>
          <input v-model="baseQuery" :placeholder="L('Escribe una base…', 'Type a base: Stellar Amulet, Expert Leather Vest…')" />
          <div v-if="baseMatches.length" class="suggest">
            <button v-for="b in baseMatches" :key="b.name" @click="rx.item.bases = [...rx.item.bases, b.name]; baseQuery = ''">
              {{ b.name }} <span class="muted small">· {{ className(b.cls) }} · {{ L('nv', 'lvl') }} {{ b.lvl }}</span>
            </button>
          </div>
          <div class="chips" style="margin-top: 8px">
            <button v-for="b in rx.item.bases" :key="b" class="pill on" :title="L('Quitar', 'Remove')" @click="rx.item.bases = rx.item.bases.filter((x) => x !== b)">{{ b }} ✕</button>
          </div>
          <label class="check" style="margin-top: 8px">
            <input v-model="rx.item.similar" type="checkbox" /> {{ L('Incluir bases parecidas (mismo tipo, nivel ±10)', 'Include similar bases (same class, level ±10)') }}
            <span v-if="rx.item.similar && rx.item.bases.length" class="muted small">· {{ similarCount }} {{ L('bases', 'bases') }}</span>
          </label>
        </div>
        <div class="box">
          <h3>{{ L('Rareza', 'Rarity') }}</h3>
          <label v-for="r in (['rare', 'magic'] as Rarity[])" :key="r" class="check">
            <input type="checkbox" :checked="rx.item.rarity.includes(r)" @change="rx.item.rarity = toggle(rx.item.rarity, r) as Rarity[]" />
            {{ rarityLabel(r) }}
          </label>
        </div>
      </div>
    </section>

    <!-- ===== Guardados ===== -->
    <section v-else>
      <h3>{{ L('Búsquedas guardadas', 'Saved searches') }}</h3>
      <p v-if="!presets.length" class="muted small">
        <template v-if="locale === 'en'">None yet. Build one in another tab and press <Save class="inline" /> to save it; here you can give it a hotkey that pastes it into the stash search.</template>
        <template v-else>{{ $t('Aún no hay ninguna. Genera una en otra pestaña y pulsa') }} <Save class="inline" /> {{ $t('para guardarla; aquí puedes darle un atajo que la pega en la búsqueda del alijo.') }}</template>
      </p>
      <div v-for="p in presets" :key="p.id" class="card preset">
        <div class="row">
          <b class="grow">{{ p.name }}</b>
          <input :value="p.hotkey ?? ''" style="width: 130px" :placeholder="L('Atajo (Shift+1)', 'Hotkey (Shift+1)')" :title="L('Atajo que pega este regex en la búsqueda del alijo', 'Hotkey that pastes this regex into the stash search')" @change="setHotkey(p, ($event.target as HTMLInputElement).value)" />
          <button class="btn sm" @click="copy(p.regex)">{{ L('Copiar', 'Copy') }}</button>
          <button v-if="mode === 'overlay'" class="btn sm" @click="api.pasteRegex(p.regex)">{{ L('Pegar', 'Paste') }}</button>
          <button class="btn sm ghost" @click="removePreset(p.id)">✕</button>
        </div>
        <input :value="p.regex" class="mono" @change="setPresetRegex(p, ($event.target as HTMLInputElement).value)" />
      </div>

      <h3>{{ L('Búsqueda manual', 'Manual search') }}</h3>
      <p class="muted small">{{ L('Para algo que no está en los generadores. Separa los términos con comas.', 'For anything the generators do not cover. Separate terms with commas.') }}</p>
      <label class="field"><span>{{ L('Debe contener alguno de', 'Must contain any of') }}</span><input v-model="include" :placeholder="L('p. ej. rarity, quantity', 'e.g. rarity, quantity')" /></label>
      <label class="field"><span>{{ L('No debe contener ninguno de', 'Must contain none of') }}</span><input v-model="exclude" :placeholder="L('p. ej. reflect, regenerat', 'e.g. reflect, regenerat')" /></label>
      <div class="row" style="margin-top: 8px">
        <input v-model="newName" :placeholder="L('Nombre', 'Name')" style="width: 200px" />
        <button class="btn" :disabled="!manual" @click="save">{{ L('Guardar', 'Save') }}</button>
      </div>
    </section>

    <p class="muted small credits">
      {{ L('Inspirado en', 'Inspired by') }} <a href="#" @click.prevent="api.openExternal('https://poe2.re')">{{ $t('poe2.re') }}</a>.
      {{ L('Los mods salen de los archivos del juego (inglés y español).', 'Mods come from the game files (English and Spanish).') }}
    </p>
  </div>
</template>

<style scoped>
.head { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; margin-bottom: 12px; }
.head h2 { margin: 0; }
.tabs, .seg { display: flex; gap: 3px; padding: 3px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); flex-wrap: wrap; }
.tabs button, .seg button { background: transparent; border: 0; color: var(--muted); font: inherit; padding: 5px 12px; border-radius: 7px; cursor: pointer; }
.seg button { padding: 3px 10px; font-size: 13px; }
.tabs button:hover, .seg button:hover { color: var(--text); }
.tabs button.on, .seg button.on { background: var(--bg-4); color: var(--gold-2); box-shadow: inset 0 0 0 1px rgba(201, 162, 75, 0.35); }
.lang { display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 13px; }
.lang select { width: auto; }

.resultbar {
  position: sticky; top: -26px; z-index: 5; display: flex; gap: 8px; align-items: center; padding: 10px;
  border-radius: 12px; border: 1px solid rgba(201, 162, 75, 0.45); background: var(--bg-2);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
}
.resultbar.bad { border-color: var(--bad); }
.out { flex: 1; font-family: Consolas, monospace; font-size: 13px; color: var(--gold-2); }
.len { font-family: Consolas, monospace; font-size: 12px; color: var(--muted); white-space: nowrap; }
.len.bad { color: var(--bad); font-weight: 700; }
.resultbar .btn svg { width: 15px; height: 15px; }
.btn.icon { padding: 7px 9px; }
.name { width: 130px; }
.opts { margin: 8px 2px 4px; gap: 14px; font-size: 13px; }
.opts label { gap: 6px; cursor: pointer; }

.cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px; margin: 10px 0; }
.cols.two { grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); }
.box { border: 1px solid var(--line); border-radius: 10px; padding: 4px 12px 12px; background: var(--bg-1); }
.box.wide { grid-column: 1 / -1; }
.box h3 { margin: 10px 0 6px; }
.check { display: flex; align-items: center; gap: 8px; padding: 3px 0; cursor: pointer; font-size: 13.5px; }
.check input { width: auto; flex: none; margin: 0; }
.pair { display: flex; align-items: center; gap: 6px; margin: 5px 0; font-size: 13.5px; }
.pair span { flex: 1; color: var(--muted); }
.pair input { width: 70px; }
.modes { margin: 10px 0 6px; gap: 10px; }
.modes h3 { margin: 0; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.pill { border: 1px solid var(--line-2); background: var(--bg-2); color: var(--muted); border-radius: 999px; padding: 4px 12px; font: inherit; font-size: 13px; cursor: pointer; }
.pill:hover { color: var(--text); }
.pill.on { color: var(--gold-2); border-color: rgba(201, 162, 75, 0.6); background: rgba(201, 162, 75, 0.12); }
.suggest { display: flex; flex-direction: column; margin-top: 4px; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
.suggest button { text-align: left; background: var(--bg-2); border: 0; border-bottom: 1px solid var(--line); color: var(--text); padding: 6px 10px; font: inherit; cursor: pointer; }
.suggest button:hover { background: var(--bg-3); }
.preset { margin-bottom: 8px; }
.preset .mono { margin-top: 6px; font-family: Consolas, monospace; font-size: 12px; }
.inline { width: 14px; height: 14px; vertical-align: -2px; }
.credits { margin-top: 18px; }
.credits a { color: var(--gold); }
</style>
