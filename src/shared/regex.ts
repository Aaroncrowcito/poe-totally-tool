// Utilidades para construir regex de la búsqueda del stash de PoE2.
// El juego admite expresiones entre comillas; "!" niega y "|" es OR.

/** Expresión que casa con enteros >= n (sin signo, hasta 3 cifras y más). */
export function atLeast(n: number): string {
  n = Math.max(0, Math.floor(n))
  if (n === 0) return '\\d+'
  const s = String(n)
  const len = s.length
  const parts: string[] = []
  // Mismo número de cifras, dígito a dígito.
  for (let i = 0; i < len; i++) {
    const d = Number(s[i])
    const prefix = s.slice(0, i)
    const rest = len - i - 1
    if (i === len - 1) {
      parts.push(`${prefix}${d === 9 ? '9' : `[${d}-9]`}`)
    } else if (d < 9) {
      parts.push(`${prefix}[${d + 1}-9]${rest ? `\\d{${rest}}`.replace('{1}', '') : ''}`)
    }
  }
  // Más cifras.
  parts.push(`[1-9]\\d{${len},}`)
  return `(${parts.join('|')})`
}

export interface RegexDraft {
  /** Cualquiera de estos términos debe aparecer. */
  include: string[]
  /** Ninguno de estos términos debe aparecer. */
  exclude: string[]
  /** Condiciones numéricas: texto anterior al número + mínimo, p.ej. {label: 'Quantity: \\+', min: 60} */
  numeric: { label: string; min: number }[]
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\"]/g, '\\$&')

/** Acorta un término para ahorrar caracteres (la búsqueda tiene un límite de longitud). */
function term(t: string): string {
  return escape(t.trim().toLowerCase())
}

export function buildRegex(d: RegexDraft): string {
  const parts: string[] = []
  const exc = d.exclude.map(term).filter(Boolean)
  if (exc.length) parts.push(`"!${exc.join('|')}"`)
  const inc = d.include.map(term).filter(Boolean)
  if (inc.length) parts.push(`"${inc.join('|')}"`)
  for (const n of d.numeric) {
    if (!n.label.trim()) continue
    parts.push(`"${n.label.trim()}${atLeast(n.min)}"`)
  }
  return parts.join(' ')
}

/** Límite de caracteres de la caja de búsqueda del stash. */
export const STASH_SEARCH_LIMIT = 250
