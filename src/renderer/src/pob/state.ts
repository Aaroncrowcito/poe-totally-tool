// Builds guardadas (guía y personaje actual) y estado del motor de PoB. Se guardan en el
// navegador de la app; la ventana y el overlay se mantienen sincronizados.
import { reactive, ref, watch } from 'vue'
import { api } from '../store'
import type { PobEngineStatus, PobKpi, PobSummary, PobTreeGeometry, SavedBuild } from '../../../shared/pob'

export type BuildSlot = 'guide' | 'current'
export type PobTab = 'view' | 'builds' | 'plans' | 'compare' | 'reco' | 'item'
export type ViewTab = 'tree' | 'gems' | 'items' | 'calcs' | 'config' | 'notes'

interface PobState {
  tab: PobTab
  /** Qué build se ve en la pestaña "Build". */
  viewSlot: BuildSlot
  viewTab: ViewTab
  guide: SavedBuild | null
  current: SavedBuild | null
  /** Contra qué build se prueban los objetos. */
  itemAgainst: BuildSlot
  /** Qué quiere mejorar en "Qué comprar". */
  kpi: PobKpi
  /** Buscar solo objetos que el personaje pueda equipar por nivel. */
  onlyEquippable: boolean
  /** Presupuesto para las búsquedas del trade (null = sin límite). Moneda '' = equivalente en exaltadas. */
  budget: { amount: number | null; currency: '' | 'exalted' | 'divine' | 'chaos' }
}

const KEY = 'poe-companion.pob'

function load(): PobState {
  const base: PobState = { tab: 'view', viewSlot: 'current', viewTab: 'tree', guide: null, current: null, itemAgainst: 'current', kpi: 'dps', onlyEquippable: true, budget: { amount: null, currency: '' } }
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return base
  }
}

export const pob = reactive(load())
let applying = false
watch(pob, () => {
  if (!applying) localStorage.setItem(KEY, JSON.stringify(pob))
}, { deep: true })
// Otra ventana (overlay / escritorio) cambió las builds.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return
  applying = true
  Object.assign(pob, load())
  applying = false
})

export const engine = ref<PobEngineStatus | null>(null)
let engineInit = false
export async function initEngine() {
  if (engineInit) return
  engineInit = true
  api.pob.onStatus((s) => (engine.value = s))
  engine.value = await api.pob.status()
  // Con el motor instalado se busca actualización (como mucho cada 12 h, lo controla main).
  if (engine.value.root) api.pob.install().then((s) => (engine.value = s))
}

/** Resúmenes ya calculados por XML (el motor tarda ~0,1 s por build). */
const summaries = new Map<string, Promise<PobSummary>>()
export function summaryOf(b: SavedBuild): Promise<PobSummary> {
  let p = summaries.get(b.xml)
  if (!p) {
    p = api.pob.summary(b.xml)
    p.catch(() => summaries.delete(b.xml))
    summaries.set(b.xml, p)
  }
  return p
}

/** Geometría del árbol de pasivas por versión del árbol (~700 KB; se pide una vez). */
const trees = new Map<string, Promise<PobTreeGeometry>>()
export function treeOf(b: SavedBuild, version: string): Promise<PobTreeGeometry> {
  let p = trees.get(version)
  if (!p) {
    p = api.pob.tree(b.xml, version)
    p.catch(() => trees.delete(version))
    trees.set(version, p)
  }
  return p
}

/** Guarda en la caché un resumen que ya trae el motor (tras editar o crear una build). */
export function primeSummary(xml: string, s: PobSummary) {
  summaries.set(xml, Promise.resolve(s))
}
