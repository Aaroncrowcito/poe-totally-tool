// Edición de builds desde la app: cada cambio lo aplica el motor de PoB y devuelve el XML
// nuevo, que se guarda en la build. Se guarda un historial para deshacer y rehacer.
import { reactive, ref } from 'vue'
import { api } from '../store'
import { pob, primeSummary, type BuildSlot } from './state'
import type { PobEditOp } from '../../../shared/pob'

const LIMIT = 60
const history = reactive<Record<BuildSlot, { undo: string[]; redo: string[] }>>({
  guide: { undo: [], redo: [] },
  current: { undo: [], redo: [] },
})
export const editBusy = ref(false)
export const editError = ref('')

const cleanErr = (e: unknown) => String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

let chain: Promise<unknown> = Promise.resolve()

/** Aplica cambios a una build. Devuelve false si el motor los rechazó (el error queda en editError). */
export function applyEdit(slot: BuildSlot, ops: PobEditOp[]): Promise<boolean> {
  const task = async () => {
    const b = pob[slot]
    if (!b) return false
    editBusy.value = true
    editError.value = ''
    try {
      const r = await api.pob.edit(b.xml, ops)
      primeSummary(r.xml, r.summary)
      const h = history[slot]
      h.undo.push(b.xml)
      if (h.undo.length > LIMIT) h.undo.shift()
      h.redo = []
      pob[slot] = { ...b, xml: r.xml }
      return true
    } catch (e) {
      editError.value = cleanErr(e)
      return false
    } finally {
      editBusy.value = false
    }
  }
  const p = chain.then(task, task)
  chain = p.catch(() => undefined)
  return p
}

export const canUndo = (slot: BuildSlot) => history[slot].undo.length > 0
export const canRedo = (slot: BuildSlot) => history[slot].redo.length > 0

export function undo(slot: BuildSlot) {
  const b = pob[slot]
  const prev = history[slot].undo.pop()
  if (!b || !prev) return
  history[slot].redo.push(b.xml)
  pob[slot] = { ...b, xml: prev }
}
export function redo(slot: BuildSlot) {
  const b = pob[slot]
  const next = history[slot].redo.pop()
  if (!b || !next) return
  history[slot].undo.push(b.xml)
  pob[slot] = { ...b, xml: next }
}

/** Empieza una build vacía de una clase en este hueco. */
export async function newBuild(slot: BuildSlot, className: string, ascendancy: string | undefined, level: number) {
  editBusy.value = true
  editError.value = ''
  try {
    const r = await api.pob.blank(className, ascendancy, level)
    primeSummary(r.xml, r.summary)
    if (pob[slot]) history[slot].undo.push(pob[slot]!.xml)
    history[slot].redo = []
    pob[slot] = { xml: r.xml, label: `${ascendancy || className} · nv ${level}`, source: 'Build nueva', importedAt: Date.now() }
  } catch (e) {
    editError.value = cleanErr(e)
  } finally {
    editBusy.value = false
  }
}
