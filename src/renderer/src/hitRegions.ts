// Zonas del overlay que aceptan el ratón aunque esté "cerrado" (la caja de la guía, el cronómetro…).
// Cada elemento registra la suya por id y al proceso principal se le manda la lista completa.
import { api } from './store'

type Rect = { x: number; y: number; width: number; height: number }
const regions = new Map<string, Rect>()

export function setHitRegion(id: string, el: HTMLElement | null) {
  if (el) {
    const r = el.getBoundingClientRect()
    regions.set(id, { x: r.left, y: r.top, width: r.width, height: r.height })
  } else regions.delete(id)
  api.setHitRegions([...regions.values()])
}
