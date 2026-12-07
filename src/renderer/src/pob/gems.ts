// Plan de gemas del leveo: qué gema tallar con cada Uncut Gem según la build importada en Builds.
// Se guarda en el navegador de la app y se sincroniza entre el overlay y la ventana.
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { api } from '../store'
import { pob, type BuildSlot } from './state'
import { gemQueue, nextGem, upcoming, type GemKind, type PlanSet } from '../../../shared/gemPlan'

interface GemState {
  /** De qué build salen las gemas. */
  source: BuildSlot
  /** Skill sets elegidos (vacío = todos, en orden). */
  sets: number[]
  /** Gemas ya talladas. */
  taken: string[]
  /** Build a la que corresponden las marcadas (si cambia, se empieza de cero). */
  buildKey: string
  /** Mostrar la próxima gema en la caja de leveo encima del juego. */
  show: boolean
}

const KEY = 'poe-companion.gems'
function load(): GemState {
  const d: GemState = { source: 'guide', sets: [], taken: [], buildKey: '', show: true }
  try {
    return { ...d, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return d
  }
}
export const gems = reactive(load())
let applying = false
watch(gems, () => !applying && localStorage.setItem(KEY, JSON.stringify(gems)), { deep: true })
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return
  applying = true
  Object.assign(gems, load())
  applying = false
})

export const gemBuild = computed(() => pob[gems.source])
export const gemPlan = shallowRef<PlanSet[] | null>(null)
export const gemError = ref('')
export const gemLoading = ref(false)

watch(
  () => gemBuild.value?.xml,
  async (xml) => {
    gemPlan.value = null
    gemError.value = ''
    if (!xml) return
    const b = gemBuild.value!
    const key = `${b.label}|${b.importedAt}`
    if (gems.buildKey !== key) {
      gems.buildKey = key
      gems.taken = []
      gems.sets = []
    }
    gemLoading.value = true
    try {
      gemPlan.value = await api.pob.gemPlan(xml)
    } catch (e) {
      gemError.value = String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    } finally {
      gemLoading.value = false
    }
  },
  { immediate: true },
)

export const gemQueues = computed(() => gemQueue(gemPlan.value ?? [], gems.sets))
export const KINDS: GemKind[] = ['skill', 'support', 'spirit']

/** Próxima gema de cada tipo (sin mirar el nivel de la Uncut). */
export const nextGems = computed(() =>
  KINDS.map((kind) => ({ kind, gem: nextGem(gemQueues.value.queue, kind, gems.taken), after: upcoming(gemQueues.value.queue, kind, gems.taken, 4).slice(1) })).filter((x) => x.gem),
)

export function toggleTaken(name: string) {
  const i = gems.taken.indexOf(name)
  if (i >= 0) gems.taken.splice(i, 1)
  else gems.taken.push(name)
}

export const ATTR_COLOR: Record<string, string> = { str: '#e0705f', dex: '#7fd07f', int: '#7fa6ff' }
