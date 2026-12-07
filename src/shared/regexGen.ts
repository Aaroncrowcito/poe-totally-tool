// Motor de los generadores de regex (vendedor, waystones, tablets, reliquias, objetos).
// Idea: para cada mod se busca el trozo de texto más corto que solo aparece en ese mod
// (y no en los demás mods posibles ni en las propiedades del objeto). Así la búsqueda
// del stash es corta y no da falsos positivos. Los datos salen de los archivos del juego
// (scripts/gen-regex-data.mjs).

export type RegexLang = 'en' | 'es'

export interface ModEntry {
  id: string
  gen: 'prefix' | 'suffix'
  lines: string[]
  /** Mismas líneas con la redacción de valores negativos ("reduced"…), si cambia. */
  alt?: string[]
  /** Tablets: tipos en los que puede salir. */
  types?: string[]
}

export interface RegexData {
  lang: RegexLang
  strings: Record<string, string>
  stats: Record<string, string | null>
  itemMods: string[][]
  itemClasses: { id: string; name: string }[]
  waystone: ModEntry[]
  tablet: ModEntry[]
  tabletTypes: Record<string, string>
  relic: ModEntry[]
  bases: { name: string; cls: string; lvl: number }[]
}

/** Límite de caracteres de la caja de búsqueda del stash. */
export const REGEX_LIMIT = 250

const ESC = /[.*+?^${}()|[\]\\"]/g
export const escapeRe = (s: string) => s.replace(ESC, '\\$&')

// ---------- números ----------

/** Expresión para enteros >= n. Con round, se redondea hacia abajo a la decena (más corta). */
export function atLeast(n: number, round = false): string {
  n = Math.max(0, Math.floor(n))
  if (round && n >= 10) n = Math.floor(n / 10) * 10
  if (n <= 0) return '\\d+'
  if (n <= 9) return `(${n === 9 ? '9' : `[${n}-9]`}|\\d\\d+)`
  const s = String(n)
  const len = s.length
  const parts: string[] = []
  for (let i = 0; i < len; i++) {
    const d = Number(s[i])
    const prefix = s.slice(0, i)
    const rest = len - i - 1
    const tail = rest === 0 ? '' : rest === 1 ? '\\d' : `\\d{${rest}}`
    if (i === len - 1) parts.push(`${prefix}${d === 9 ? '9' : d === 0 ? '\\d' : `[${d}-9]`}`)
    else if (d < 9) parts.push(`${prefix}${d + 1 === 9 ? '9' : `[${d + 1}-9]`}${tail}`)
  }
  parts.push(len === 1 ? '\\d\\d+' : `\\d{${len + 1},}`)
  // [1-9]\d con prefijo 0 no ocurre: los números del juego no llevan ceros a la izquierda.
  return `(${parts.join('|')})`
}

/** Enteros entre min y max (pocos valores: se listan). */
export function between(min: number, max: number): string {
  const out: string[] = []
  for (let i = min; i <= max; i++) out.push(String(i))
  return out.length === 1 ? out[0] : `(${out.join('|')})`
}

// ---------- términos únicos ----------

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ')

/**
 * Trozo más corto de `texts` (todas las variantes de un mod) que no aparece en `others`.
 * Debe estar en todas las variantes (p. ej. "increased" y "reduced"). Sin '#'.
 */
export function uniqueToken(texts: string[], others: string[]): string | null {
  const variants = texts.map(norm)
  const pool = others.map(norm)
  const base = variants[0]
  const segments = base.split('#').map((s) => s)
  const cands = new Map<number, string[]>()
  for (const seg of segments) {
    for (let i = 0; i < seg.length; i++) {
      for (let j = i + 2; j <= seg.length; j++) {
        const c = seg.slice(i, j)
        if (c.startsWith(' ') || c.endsWith(' ')) continue
        const list = cands.get(c.length) ?? []
        list.push(c)
        cands.set(c.length, list)
      }
    }
  }
  const lengths = [...cands.keys()].sort((a, b) => a - b)
  for (const len of lengths) {
    // Preferir trozos sin símbolos (se escapan y ocupan más) y sin espacios.
    const list = [...new Set(cands.get(len)!)].sort((a, b) => score(a) - score(b))
    for (const c of list) {
      if (!variants.every((v) => v.includes(c))) continue
      if (pool.some((o) => o.includes(c))) continue
      return c
    }
  }
  return null
}
/** Texto con '#' -> regex ('#' = número). */
const toRe = (c: string) => escapeRe(c).replace(/#/g, '\\d+')

/**
 * Como uniqueToken pero devuelve una regex y, si no hay trozo literal único (un mod
 * contenido en otro), usa el número como parte del término: "\d+ extra packs".
 */
export function uniqueRegex(texts: string[], others: string[]): string {
  const lit = uniqueToken(texts, others)
  if (lit) return escapeRe(lit)
  const variants = texts.map(norm)
  const pool = others.map((o) => norm(o).replace(/#/g, '10'))
  const base = variants[0]
  for (let len = 3; len <= base.length; len++) {
    for (let i = 0; i + len <= base.length; i++) {
      const c = base.slice(i, i + len)
      if (!c.includes('#') || c.startsWith(' ') || c.endsWith(' ')) continue
      if (!variants.every((v) => v.includes(c))) continue
      const r = new RegExp(toRe(c))
      if (pool.some((o) => r.test(o))) continue
      return toRe(c)
    }
  }
  return toRe(base)
}
/**
 * Para el vendedor: entre todos los mods de equipo casi nunca hay un trozo exclusivo
 * ("attack speed" sale también en mods de esbirros…). Se busca el trozo más corto que no
 * casa con más líneas que el texto completo del mod: la mejor precisión posible, en corto.
 */
export function bestToken(text: string, pool: string[]): string {
  const t = norm(text)
  const lines = [...new Set(pool.map(norm))].filter((l) => l !== t)
  const segs = t.split('#').map((s) => s.trim()).filter(Boolean)
  const longest = segs.sort((a, b) => b.length - a.length)[0] ?? t
  const target = new Set(lines.filter((l) => l.includes(longest)))
  for (let len = 2; len <= longest.length; len++) {
    const seen = new Set<string>()
    const cands: string[] = []
    for (const seg of segs)
      for (let i = 0; i + len <= seg.length; i++) {
        const c = seg.slice(i, i + len)
        if (c.startsWith(' ') || c.endsWith(' ') || seen.has(c)) continue
        seen.add(c)
        cands.push(c)
      }
    cands.sort((a, b) => score(a) - score(b))
    for (const c of cands) if (lines.every((l) => !l.includes(c) || target.has(l))) return escapeRe(c)
  }
  return escapeRe(longest)
}

const score = (c: string) => (/[^\p{L}\d ]/u.test(c) ? 2 : 0) + (c.includes(' ') ? 1 : 0)

/** Término (ya escapado como regex) de cada mod de una lista, único frente al resto y a `extra` (propiedades del objeto). */
export function tokensFor(mods: ModEntry[], extra: string[] = []): Map<string, string> {
  const out = new Map<string, string>()
  const texts = mods.map((m) => m.lines.join('\n'))
  mods.forEach((m, i) => {
    const others = [...texts.filter((_, k) => k !== i), ...mods.filter((_, k) => k !== i).flatMap((o) => o.alt ?? []), ...extra]
    // Mods de varias líneas: sirve cualquier línea.
    let best: string | null = null
    m.lines.forEach((line, li) => {
      const t = uniqueRegex([line, ...(m.alt ? [m.alt[li]] : [])], others)
      if (!best || t.length < best.length) best = t
    })
    out.set(m.id + '|' + texts[i], best!)
  })
  return out
}
export const modKey = (m: ModEntry) => m.id + '|' + m.lines.join('\n')

// ---------- armar la búsqueda ----------

/** "a|b|c" entre comillas; con negate, "!a|b|c". */
export function anyOf(terms: string[], negate = false): string {
  const t = [...new Set(terms.filter(Boolean))]
  if (!t.length) return ''
  return `"${negate ? '!' : ''}${t.map(escapeTerm).join('|')}"`
}
/** Cada término debe aparecer (términos separados por espacio). */
export function allOf(terms: string[]): string {
  return [...new Set(terms.filter(Boolean))].map((t) => `"${escapeTerm(t)}"`).join(' ')
}
/** Los términos ya pueden traer regex (números); solo se escapan las comillas. */
const escapeTerm = (t: string) => t.replace(/"/g, '')
export const join = (...parts: string[]) => parts.filter(Boolean).join(' ')

/** Sufijo más corto de `label` que no es sufijo de ninguna otra etiqueta ("Item Rarity" -> "m rarity"). */
export function labelSuffix(label: string, others: string[]): string {
  const l = norm(label)
  const o = others.map(norm).filter((x) => x !== l)
  for (let k = 3; k <= l.length; k++) {
    const suf = l.slice(-k)
    if (suf.startsWith(' ')) continue
    if (!o.some((x) => x.endsWith(suf))) return suf
  }
  return l
}

/** Plantilla con '#' -> regex con el número >= min, recortada a lo justo para ser única. */
export function numericTerm(template: string, numRe: string, others: string[]): string {
  const t = norm(template)
  const pos = t.indexOf('#')
  if (pos < 0) return escapeRe(t)
  const left = t.slice(0, pos)
  const right = t.slice(pos + 1)
  const pool = others.map(norm)
  // Ampliar el contexto alrededor del número hasta que sea único.
  for (let size = 3; size <= t.length; size++) {
    for (let l = 0; l <= size; l++) {
      const r = size - l
      if (l > left.length || r > right.length) continue
      const L = left.slice(left.length - l)
      const R = right.slice(0, r)
      if (L.startsWith(' ') || R.endsWith(' ')) continue
      const probe = new RegExp(escapeRe(L) + '[+-]?\\d+' + escapeRe(R))
      if (pool.some((o) => probe.test(o.replace(/#/g, '10')))) continue
      return escapeRe(L) + numRe + escapeRe(R)
    }
  }
  return escapeRe(left) + numRe + escapeRe(right)
}
