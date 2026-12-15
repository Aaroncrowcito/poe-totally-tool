// Precios en pantalla para listas de recompensas (p. ej. "Runeshape Combinations" de Expedición en la 1.0).
// El proceso principal hace una captura, el OCR de Windows devuelve las líneas de texto con su posición,
// y aquí se decide qué líneas son filas de la lista ("10x Chaos Orb", "1x Olroth's Saga") y cuánto vale cada una.
// No lee la memoria del juego ni actúa en él: solo mira la pantalla, como harías tú.
import { tr } from './i18n'

export interface OcrLine {
  text: string
  /** Rectángulo de la línea en píxeles de la captura. */
  x: number
  y: number
  w: number
  h: number
}

/** Etiqueta de precio para el overlay, en píxeles CSS de la ventana del overlay (= ventana del juego). */
export interface RewardLabel {
  x: number
  /** Centro vertical de la fila. */
  y: number
  h: number
  text: string
  unit?: RewardUnit
}

/** Lo que el proceso principal manda al overlay en cada lectura. */
export interface RewardPayload {
  labels: RewardLabel[]
  /** searching = buscando la lista; none = no se encontró; error = falló el OCR o la captura. */
  status?: 'searching' | 'none' | 'error'
  message?: string
}

export interface RewardRow {
  name: string
  qty: number
  /** Gema de la fila ("Skill: Rain of Blades" -> "Rain of Blades"): poe.ninja no tiene su precio, se busca en trade. */
  gem?: string
  /** Precio aproximado (anuncios de trade), se muestra con "~". */
  approx?: boolean
  /** Precio de una unidad en exaltadas (undefined = se leyó la fila pero no hay precio). */
  each?: number
  /** Borde derecho del texto y centro vertical de la fila (píxeles de la captura). */
  right: number
  y: number
  h: number
}

/** "Saqawal’s Rune of the Sky" -> "saqawal's rune of the sky" */
export const normName = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’`´]/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Fila de gema: "Skill: Rain of Blades", "Support: Runic Infusion", "Spirit: …" (el OCR puede leer ";" o "." por ":"). */
const GEM_ROW = /^(skill|support|spirit)\s*[:;.]\s*(.+)$/i

/** Cantidad al principio de la fila: "10x", "1x" (el OCR a veces lee "IX" o "lx"). */
const QTY = /^\s*(\d{1,3}|[il|!]{1,2})\s*[x×]\s+(.+)$/i

export function splitQty(text: string): { qty: number; rest: string } {
  const m = QTY.exec(text)
  if (!m) return { qty: 1, rest: text.trim() }
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : 1
  return { qty: n || 1, rest: m[2].trim() }
}

function lev(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (cur[j] < best) best = cur[j]
    }
    if (best > max) return max + 1
    prev = cur
  }
  return prev[b.length]
}

export interface PriceIndex {
  /** nombre normalizado -> [nombre, precio en exaltadas] */
  byNorm: Map<string, [string, number]>
}

export function buildPriceIndex(prices: Record<string, number>): PriceIndex {
  const byNorm = new Map<string, [string, number]>()
  for (const [name, ex] of Object.entries(prices)) if (ex > 0) byNorm.set(normName(name), [name, ex])
  return { byNorm }
}

/** Objeto con precio que mejor casa con el texto leído (tolera algún error del OCR y basura al final). */
export function matchItem(text: string, idx: PriceIndex): [string, number] | null {
  const n = normName(text)
  if (n.length < 4) return null
  const tries = [n]
  // Basura suelta al final ("Vorana's Saga t"): se prueba también sin la última palabra corta.
  const cut = n.replace(/\s+\S{1,2}$/, '')
  if (cut !== n) tries.push(cut)
  for (const t of tries) {
    const exact = idx.byNorm.get(t)
    if (exact) return exact
  }
  let best: [string, number] | null = null
  let bestD = Infinity
  for (const t of tries) {
    const max = Math.max(1, Math.floor(t.length * 0.12))
    for (const [k, v] of idx.byNorm) {
      const d = lev(t, k, max)
      if (d <= max && d < bestD) {
        best = v
        bestD = d
      }
    }
  }
  return best
}

/**
 * Filas de la lista de recompensas. Las filas de la lista están alineadas a la derecha (mismo borde derecho),
 * así se descarta el texto suelto de la pantalla (tooltips, nombres de NPC…): se queda el grupo más grande
 * de líneas con precio alineadas, y las demás líneas alineadas con él salen sin precio.
 */
export function findRewardRows(lines: OcrLine[], idx: PriceIndex, imageWidth: number): RewardRow[] {
  // Margen del borde derecho: el OCR a veces añade una letra suelta al final ("Saga t").
  const tol = Math.max(10, imageWidth * 0.02)
  const priced: RewardRow[] = []
  const others: OcrLine[] = []
  for (const l of lines) {
    const { qty, rest } = splitQty(l.text)
    const m = GEM_ROW.test(rest) ? null : matchItem(rest, idx)
    const row = { right: l.x + l.w, y: l.y + l.h / 2, h: l.h }
    if (m) priced.push({ name: m[0], qty, each: m[1], ...row })
    else others.push(l)
  }
  // Grupo más grande por borde derecho.
  let best: RewardRow[] = []
  for (const r of priced) {
    const group = priced.filter((o) => Math.abs(o.right - r.right) <= tol)
    if (group.length > best.length) best = group
  }
  if (best.length < 2) return []
  const edge = best.reduce((s, r) => s + r.right, 0) / best.length
  const rows = [...best]
  for (const l of others) {
    const right = l.x + l.w
    const y = l.y + l.h / 2
    if (Math.abs(right - edge) <= tol && /[a-z]{3}/i.test(l.text) && !/^[\d\s.,()]+$/.test(l.text)) {
      const { qty, rest } = splitQty(l.text)
      const gem = GEM_ROW.exec(rest)?.[2]?.trim()
      rows.push({ name: rest, qty, right, y, h: l.h, ...(gem ? { gem } : {}) })
    }
  }
  return rows.sort((a, b) => a.y - b.y)
}

/** "224 (22.4 each)" en exaltadas, o en divinas si el total pasa de una divina. */
export type RewardUnit = 'c' | 'ex' | 'div'

/** Texto del precio: en la moneda base (caos o exaltadas; `baseEx` = exaltadas que vale una unidad de la base)
 *  y en divinas si el total pasa de una. Sin precio de la moneda base, en exaltadas. */
export function formatReward(
  row: RewardRow,
  divineEx: number,
  base: { unit: 'c' | 'ex'; ex: number } = { unit: 'ex', ex: 1 },
): { text: string; unit: RewardUnit } | null {
  if (row.each === undefined) return null
  const total = row.each * row.qty
  if (!(base.ex > 0)) base = { unit: 'ex', ex: 1 }
  const unit: RewardUnit = divineEx > 0 && total >= divineEx ? 'div' : base.unit
  const k = unit === 'div' ? divineEx : base.ex
  const f = (v: number) => (v >= 100 ? Math.round(v).toString() : v >= 10 ? v.toFixed(1) : v >= 1 ? v.toFixed(2).replace(/0$/, '') : v.toFixed(2))
  const t = row.qty > 1 ? tr('{total} ({each} c/u)', { total: f(total / k), each: f(row.each / k) }) : f(total / k)
  const text = row.approx ? `~${t}` : t
  return { text, unit }
}
