<script setup lang="ts">
// Pestaña "Progresión": carpetas con todas las versiones de una build (Acto 1, Acto 2… endgame) del
// planificador del juego. La app deja en la carpeta del juego la versión que toca y, al pasar del nivel
// de una versión, pregunta si cambiar a la siguiente.
import { computed, onMounted, ref, watch } from 'vue'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, ExternalLink, FilePlus2, FolderOpen, FolderPlus, Gamepad2, RefreshCw, RotateCcw, Trash2, Undo2, PackageMinus, X } from 'lucide-vue-next'
import { api, state } from '../../store'
import { initPlans, plain, plans } from '../../plans'
import { slotLabel } from '../../pob/labels'
import { gm, gn } from '../../i18n'
import { gemKey, managedFileName, versionForLevel, type BuildPlan, type PlanGroup, type VersionDetail } from '../../../../shared/buildPlan'
import { tr } from '../../../../shared/i18n'

const found = ref<(PlanGroup & { imported: boolean })[]>([])
const busy = ref(false)
const error = ref('')
const lib = computed(() => plans.state?.library ?? { activeId: null, plans: [] })
const toImport = computed(() => found.value.filter((g) => !g.imported))
const level = computed(() => state.leveling?.characterLevel)
const charName = computed(() => state.leveling?.characterName)

async function run<T>(f: () => Promise<T>): Promise<T | undefined> {
  error.value = ''
  busy.value = true
  try {
    return await f()
  } catch (e) {
    error.value = String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  } finally {
    busy.value = false
  }
}
const apply = async (f: () => Promise<typeof plans.state>) => {
  const s = await run(f)
  if (s) plans.state = s
}

/** Busca en la carpeta del juego builds que aún no estén en la app. Con aviso=true dice qué encontró. */
async function rescan(aviso = false) {
  found.value = (await run(() => api.plans.scan())) ?? []
  if (!aviso) return
  const n = found.value.filter((g) => !g.imported).length
  info.value = n
    ? tr('Hay {n} builds nuevas en la carpeta del juego: están abajo.', { n })
    : tr('No hay builds nuevas en la carpeta del juego (el archivo «PoE Totally Tool - …» es el de la build que está en el juego).')
}
onMounted(async () => {
  error.value = await initPlans()
  await rescan()
  // Nombres oficiales de las gemas desde PoB (si el motor está instalado); si no, se deducen del id.
  try {
    gemNames.value = new Map((await api.pob.gemList()).map((g) => [gemKey(g.id), g.name]))
  } catch {}
})
const gemNames = ref(new Map<string, string>())
const gemName = (g: { id: string; name: string }) => gn(gemNames.value.get(gemKey(g.id)) ?? g.name)
watch(() => lib.value.plans.length, () => rescan())

const create = (g: PlanGroup) => apply(() => api.plans.create(g.key))

// --- añadir desde archivos .build (p. ej. de Descargas) ---
const info = ref('')
async function importFiles() {
  info.value = ''
  const r = await run(() => api.plans.importFiles())
  if (!r) return
  plans.state = r.state
  if (r.skipped) info.value = tr('{n} builds ya estaban en la lista.', { n: r.skipped })
  else if (!r.added) info.value = ''
  await rescan()
}

// --- varias builds: la que está en el juego va primero y abierta; las demás, plegadas ---
const sorted = computed(() => [...lib.value.plans].sort((a, b) => Number(b.id === lib.value.activeId) - Number(a.id === lib.value.activeId)))
const expanded = ref<Record<string, boolean>>({})
const isOpen = (p: BuildPlan) => expanded.value[p.id] ?? p.id === lib.value.activeId
const putInGame = (p: BuildPlan) => apply(() => api.plans.track(p.id))

// --- detalle de una versión ---
const open = ref<Record<string, number | null>>({})
const details = ref<Record<string, VersionDetail | null>>({})
async function toggle(p: BuildPlan, i: number) {
  if (open.value[p.id] === i) return (open.value[p.id] = null)
  open.value[p.id] = i
  const k = `${p.id}:${i}:${p.versions[i].file}`
  if (!(k in details.value)) details.value[k] = (await run(() => api.plans.detail(p.id, i))) ?? null
}
const detailOf = (p: BuildPlan) => {
  const i = open.value[p.id]
  return i == null || !p.versions[i] ? null : details.value[`${p.id}:${i}:${p.versions[i].file}`]
}

/** "Helm1" -> "Casco", "Ring2" -> "Anillo 2". */
function gameSlot(id: string) {
  const n = /(\d+)$/.exec(id)?.[1] ?? '1'
  const base = id.replace(/\d+$/, '')
  const map: Record<string, string> = { Helm: 'Helmet', BodyArmour: 'Body Armour', Gloves: 'Gloves', Boots: 'Boots', Amulet: 'Amulet', Belt: 'Belt', Offhand: 'Weapon 2' }
  return slotLabel(map[base] ?? `${base} ${n}`)
}
/** Texto del objeto del planificador: la primera línea es la base, las demás, mods numerados. */
function itemLines(text?: string) {
  const [base, ...mods] = (text ?? '').split('\n').map((l) => l.trim()).filter(Boolean)
  return { base: base ? gn(base) : '', mods: mods.map((m) => gm(m.replace(/^\d+[.)]\s*/, ''))) }
}

// --- edición ---
const levels = ref<Record<string, number[]>>({})
watch(
  () => lib.value.plans,
  (ps) => {
    for (const p of ps) levels.value[p.id] = p.versions.map((v) => v.untilLevel)
  },
  { immediate: true, deep: true },
)
const saveLevels = (p: BuildPlan) => apply(() => api.plans.update(p.id, { untilLevels: plain(levels.value[p.id]) }))
function move(p: BuildPlan, i: number, d: -1 | 1) {
  const order = p.versions.map((_, k) => k)
  const j = i + d
  if (j < 0 || j >= order.length) return
  ;[order[i], order[j]] = [order[j], order[i]]
  apply(() => api.plans.update(p.id, { order }))
}
const setCharacter = (p: BuildPlan, name: string) => apply(() => api.plans.update(p.id, { character: name || null }))
const rename = (p: BuildPlan, title: string) => title.trim() && title.trim() !== p.title && apply(() => api.plans.update(p.id, { title }))
const confirmDelete = ref<string | null>(null)
function remove(p: BuildPlan) {
  if (confirmDelete.value !== p.id) return (confirmDelete.value = p.id)
  confirmDelete.value = null
  apply(() => api.plans.remove(p.id))
}

/** Versión que toca al nivel actual del personaje que sigue la carpeta. */
function suggested(p: BuildPlan): number | null {
  if (!level.value) return null
  if (p.character && charName.value && p.character !== charName.value) return null
  const i = versionForLevel(p.versions, level.value)
  return i !== p.active ? i : null
}
</script>

<template>
  <div class="plans">
    <div class="card intro">
      <p>
        {{ $t('Junta en una carpeta todas las versiones de una build (Acto 1, Acto 2… endgame) del planificador de builds del juego. La app deja en el juego la versión que toca a tu nivel y, cuando lo pasas, te pregunta si cambiar a la siguiente.') }}
      </p>
      <p class="muted small">
        {{ $t('Puedes tener varias builds: solo la que pongas en el juego está en la carpeta del planificador y sigue tu nivel. Descarga las versiones de la guía (en mobalytics: «Export to game») y añádelas, o ponlas en la carpeta del planificador:') }}
        <code>{{ plans.state?.dir }}</code>
      </p>
      <div class="row">
        <button class="btn primary sm" :disabled="busy" @click="importFiles()"><FilePlus2 />{{ $t('Añadir build (.build)…') }}</button>
        <button class="btn sm" @click="api.plans.openFolder()"><FolderOpen />{{ $t('Abrir la carpeta del juego') }}</button>
        <button class="btn sm ghost" :title="plans.state?.libDir" @click="api.plans.openLibrary()"><FolderOpen />{{ $t('Abrir la carpeta de la app') }}</button>
        <button class="btn sm" :disabled="busy" :title="$t('Busca builds nuevas que hayas puesto a mano en la carpeta del juego')" @click="rescan(true)"><RefreshCw />{{ $t('Buscar en la carpeta del juego') }}</button>
      </div>
      <p v-if="info" class="muted small">{{ info }}</p>
      <p v-if="error" class="error small">{{ error }}</p>
    </div>

    <!-- Builds de la carpeta del juego que aún no tienen carpeta -->
    <div v-for="g in toImport" :key="g.key" class="card found">
      <div class="top">
        <div>
          <b>{{ g.title }}</b>
          <span v-if="g.author" class="muted small"> · {{ g.author }}</span>
          <div class="muted small">{{ $t('{n} versiones en la carpeta del juego', { n: g.versions.length }) }}</div>
        </div>
        <button class="btn primary sm" :disabled="busy" @click="create(g)"><FolderPlus />{{ $t('Crear carpeta de progresión') }}</button>
      </div>
      <div class="chips">
        <span v-for="v in g.versions" :key="v.file" class="tag">{{ v.label }} <i>≤ {{ v.untilLevel }}</i></span>
      </div>
      <p class="muted small note">{{ $t('Al crearla, las versiones sueltas se guardan en la app y en el juego queda una sola build que se va cambiando. Puedes devolverlas cuando quieras.') }}</p>
    </div>
    <p v-if="!toImport.length && !lib.plans.length" class="muted small empty">{{ $t('Todavía no tienes builds: añade los archivos .build de una guía.') }}</p>

    <!-- Carpetas creadas -->
    <div v-for="p in sorted" :key="p.id" :class="['card', 'plan', { tracking: lib.activeId === p.id }]">
      <div class="top">
        <button class="icon fold" :title="isOpen(p) ? $t('Plegar') : $t('Desplegar')" @click="expanded[p.id] = !isOpen(p)">
          <ChevronDown v-if="isOpen(p)" /><ChevronRight v-else />
        </button>
        <div class="title">
          <input class="name" :value="p.title" :title="$t('Nombre de la carpeta')" @change="rename(p, ($event.target as HTMLInputElement).value)" />
          <div class="muted small">
            <template v-if="p.author">{{ p.author }} · </template>
            <a v-if="p.link" href="#" @click.prevent="api.openExternal(p.link)">{{ $t('ver la guía') }} <ExternalLink class="inline" /></a>
            <template v-if="!isOpen(p)"> · {{ $t('{n} versiones · ahora «{v}»', { n: p.versions.length, v: p.versions[p.active]?.label }) }}</template>
          </div>
        </div>
        <template v-if="lib.activeId === p.id">
          <span class="badge big"><Gamepad2 />{{ $t('En el juego · sigue tu nivel') }}</span>
          <button class="btn sm ghost" :disabled="busy" :title="$t('Quita su archivo de la carpeta del juego y deja de seguir tu nivel')" @click="apply(() => api.plans.track(null))"><X />{{ $t('Quitar del juego') }}</button>
        </template>
        <button v-else class="btn primary sm" :disabled="busy" :title="$t('Sustituye en el juego a la build que hubiera')" @click="putInGame(p)"><Gamepad2 />{{ $t('Poner en el juego') }}</button>
      </div>

      <template v-if="isOpen(p)">
      <div class="row who">
        <label class="small">
          {{ $t('Personaje') }}
          <input :value="p.character ?? ''" :placeholder="$t('el primero que suba de nivel')" @change="setCharacter(p, ($event.target as HTMLInputElement).value)" />
        </label>
        <span v-if="level" class="muted small">{{ $t('Ahora: {name} nivel {level}', { name: charName ?? '?', level }) }}</span>
        <button v-if="suggested(p) != null" class="btn sm" @click="apply(() => api.plans.setVersion(p.id, suggested(p)!))">
          {{ $t('A tu nivel toca «{v}»: usarla', { v: p.versions[suggested(p)!].label }) }}
        </button>
      </div>

      <ol class="versions">
        <li v-for="(v, i) in p.versions" :key="v.file" :class="{ active: i === p.active }">
          <div class="vrow">
            <button class="icon" :title="$t('Ver qué trae')" @click="toggle(p, i)">
              <ChevronDown v-if="open[p.id] === i" /><ChevronRight v-else />
            </button>
            <span class="label" @click="toggle(p, i)">{{ v.label }}</span>
            <span class="muted small">{{ $t('{p} pasivas · {s} gemas', { p: v.passives, s: v.skills }) }}</span>
            <span class="grow"></span>
            <label v-if="i < p.versions.length - 1" class="small until">
              {{ $t('hasta nivel') }}
              <input v-model.number="levels[p.id][i]" type="number" min="1" max="100" @change="saveLevels(p)" />
            </label>
            <span v-else class="small muted until">{{ $t('hasta el final') }}</span>
            <span v-if="i === p.active" class="badge">{{ lib.activeId === p.id ? $t('En el juego') : $t('Actual') }}</span>
            <button v-else class="btn sm ghost" :disabled="busy" @click="apply(() => api.plans.setVersion(p.id, i))">{{ $t('Usar esta') }}</button>
            <button class="icon" :disabled="i === 0" :title="$t('Subir')" @click="move(p, i, -1)"><ArrowUp /></button>
            <button class="icon" :disabled="i === p.versions.length - 1" :title="$t('Bajar')" @click="move(p, i, 1)"><ArrowDown /></button>
          </div>
          <div v-if="open[p.id] === i && detailOf(p)" class="detail">
            <div class="col">
              <h4>{{ $t('Gemas') }}</h4>
              <div v-for="(s, k) in detailOf(p)!.skills" :key="k" class="gem">
                <b>{{ gemName(s) }}</b><span v-if="s.from > 1" class="lv">{{ $t('nv {n}', { n: s.from }) }}</span>
                <div v-if="s.supports.length" class="sup">
                  <span v-for="(x, j) in s.supports" :key="j">{{ gemName(x) }}<i v-if="x.from > 1"> ({{ $t('nv {n}', { n: x.from }) }})</i></span>
                </div>
              </div>
            </div>
            <div class="col">
              <h4>{{ $t('Equipo') }}</h4>
              <div v-for="(it, k) in detailOf(p)!.items" :key="k" class="item">
                <span class="slot">{{ gameSlot(it.slot) }}<span v-if="it.from > 1" class="lv">{{ $t('nv {n}', { n: it.from }) }}</span></span>
                <div>
                  <b v-if="it.unique" class="unique">{{ gn(it.unique) }}</b>
                  <template v-else-if="it.text">
                    <b>{{ itemLines(it.text).base }}</b>
                    <div v-for="(m, j) in itemLines(it.text).mods" :key="j" class="mod">{{ m }}</div>
                  </template>
                </div>
              </div>
            </div>
          </div>
        </li>
      </ol>

      <p v-if="lib.activeId === p.id" class="muted small hint">
        {{ $t('En el planificador del juego elige «{file}». Al cambiar de versión, si el juego no la actualiza, vuelve a elegirla o reinicia el juego.', { file: managedFileName(p.title).replace(/\.build$/, '') }) }}
      </p>
      <div class="row actions">
        <template v-if="p.source !== 'files'">
        <button v-if="!p.originalsStored" class="btn sm" :disabled="busy" :title="$t('Se guardan en la app y puedes devolverlas cuando quieras')" @click="apply(() => api.plans.storeOriginals(p.id))">
          <PackageMinus />{{ $t('Quitar las versiones sueltas del juego') }}
        </button>
        <button v-else class="btn sm" :disabled="busy" @click="apply(() => api.plans.restoreOriginals(p.id))"><Undo2 />{{ $t('Devolver las versiones al juego') }}</button>
        </template>
        <button class="btn sm ghost" :disabled="busy" @click="apply(() => api.plans.update(p.id, { resetLevels: true }))"><RotateCcw />{{ $t('Orden y niveles por defecto') }}</button>
        <span class="grow"></span>
        <button class="btn sm ghost danger" :disabled="busy" @click="remove(p)">
          <Trash2 />{{ confirmDelete === p.id ? $t('¿Seguro? Pulsa otra vez') : $t('Borrar carpeta') }}
        </button>
      </div>
      <p v-if="confirmDelete === p.id" class="muted small">
        {{ p.originalsStored ? $t('Las versiones vuelven a la carpeta del juego; solo se borra la copia de la app.') : $t('Solo se borra la copia de la app.') }}
      </p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.plans { display: flex; flex-direction: column; gap: 12px; }
.intro p { margin: 0 0 8px; }
code { font-size: 11.5px; word-break: break-all; color: var(--gold-2); }
.row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.grow { flex: 1; }
.top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.chips { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
.tag { padding: 2px 8px; border-radius: 6px; background: var(--bg-3); border: 1px solid var(--line); font-size: 12px; }
.tag i { color: var(--muted); font-style: normal; }
.empty { text-align: center; padding: 10px; }
.note { margin: 8px 0 0; }
.plan.tracking { border-color: rgba(201, 162, 75, 0.55); }
.title { flex: 1; min-width: 0; }
.name { width: 100%; background: transparent; border: 1px solid transparent; color: var(--gold-2); font: inherit; font-size: 16px; font-weight: 700; padding: 2px 4px; border-radius: 6px; }
.name:hover, .name:focus { border-color: var(--line); background: var(--bg-2); }
.fold { margin-top: 4px; }
.badge.big { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; font-size: 12.5px; white-space: nowrap; }
.badge.big svg { width: 14px; height: 14px; }
.top > .btn { white-space: nowrap; }
.switch { display: flex; align-items: center; gap: 6px; white-space: nowrap; cursor: pointer; font-size: 13px; }
.who { margin: 8px 0; }
.who input { margin-left: 6px; width: 180px; }
.versions { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.versions li { border: 1px solid var(--line); border-radius: 8px; background: var(--bg-2); }
.versions li.active { border-color: rgba(201, 162, 75, 0.6); box-shadow: inset 3px 0 0 var(--gold); }
.vrow { display: flex; align-items: center; gap: 8px; padding: 5px 8px; }
.label { font-weight: 600; cursor: pointer; }
.until input { width: 52px; margin-left: 4px; }
.badge { font-size: 11.5px; padding: 2px 8px; border-radius: 6px; background: var(--gold-grad); color: #1d1606; font-weight: 700; }
button.icon { display: grid; place-items: center; width: 24px; height: 24px; border: 0; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer; padding: 0; }
button.icon:hover:not(:disabled) { color: var(--gold-2); background: var(--bg-3); }
button.icon:disabled { opacity: 0.3; cursor: default; }
button.icon svg { width: 15px; height: 15px; }
.detail { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; padding: 6px 12px 10px 40px; border-top: 1px solid var(--line); }
.detail h4 { margin: 4px 0 6px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); }
.gem { margin-bottom: 6px; }
.gem b { color: #8fd1ff; }
.sup { display: flex; flex-wrap: wrap; gap: 3px 10px; font-size: 12px; color: var(--muted); padding-left: 10px; }
.sup i { font-style: normal; color: var(--dim); }
.lv { margin-left: 6px; font-size: 11px; color: var(--dim); }
.item { display: grid; grid-template-columns: 110px 1fr; gap: 8px; margin-bottom: 7px; font-size: 12.5px; }
.slot { color: var(--muted); }
.slot .lv { display: block; margin: 0; }
.unique { color: #d9822b; }
.mod { color: #8888ff; font-size: 12px; }
.hint { margin: 10px 0 6px; }
.danger:hover { color: #ff8a7a; border-color: #a04a3c; }
.inline { width: 12px; height: 12px; vertical-align: -1px; }
</style>
