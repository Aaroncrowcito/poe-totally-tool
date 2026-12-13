// Datos de Exile UI incluidos con la app (ver data/exile-ui/LICENSE-exile-ui.md).
import guideJson from './data/exile-ui/guide.json'
import areasJson from './data/exile-ui/areas.json'
import assetsJson from './data/exile-ui/assets.json'
// Actos 5 y 6 (1.0), que la guía de Exile UI aún no trae: nombres y niveles sacados del juego (scripts/gen-acts-data.mjs).
import actsExtraJson from './data/acts-extra.json'
import type { Area, RawGuide } from './guide'

export const DEFAULT_GUIDE = guideJson as unknown as RawGuide
// Si Exile UI añade esas zonas, sus datos (con nivel recomendado) mandan sobre los nuestros.
export const AREAS = [...(actsExtraJson as Area[][]), ...(areasJson as Area[][])]
export const ASSETS = assetsJson as { icons: string[]; hints: string[]; layouts: string[] }

/** Layouts de una zona agrupados en árbol: "g1_13_1 2_1.jpg" es hijo de "g1_13_1 2.jpg". */
export interface LayoutNode {
  key: string
  file: string
  children: LayoutNode[]
  /** Muestra no concluyente ("x") o genérica ("y"). */
  sample: boolean
}

export function layoutsFor(areaId: string | undefined, files = ASSETS.layouts): LayoutNode[] {
  if (!areaId) return []
  const prefix = `${areaId.toLowerCase()} `
  const keys = files
    .filter((f) => f.toLowerCase().startsWith(prefix))
    .map((f) => ({ key: f.slice(prefix.length).replace(/\.(jpg|png)$/i, ''), file: f }))
  const byKey = new Map(keys.map((k) => [k.key, { ...k, children: [] as LayoutNode[], sample: /[xy]/i.test(k.key) }]))
  const roots: LayoutNode[] = []
  for (const node of byKey.values()) {
    const parentKey = node.key.includes('_') ? node.key.slice(0, node.key.lastIndexOf('_')) : null
    const parent = parentKey ? byKey.get(parentKey) : undefined
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  const sort = (a: LayoutNode, b: LayoutNode) => a.key.localeCompare(b.key, undefined, { numeric: true })
  const deep = (list: LayoutNode[]) => {
    list.sort(sort)
    list.forEach((n) => deep(n.children))
    return list
  }
  return deep(roots)
}

/** ¿Hay layouts para esta zona? */
export function hasLayouts(areaId: string | undefined): boolean {
  if (!areaId) return false
  const prefix = `${areaId.toLowerCase()} `
  return ASSETS.layouts.some((f) => f.toLowerCase().startsWith(prefix))
}
