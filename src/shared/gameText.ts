// Traducción del contenido del juego con su texto oficial (diccionario sacado de los archivos del juego por
// scripts/gen-i18n-data.mjs). Puro y sin dependencias para poder testearlo.

export interface GameDict {
  names: Record<string, string>
  client: Record<string, [string, string]>
  /** Plantilla inglesa -> española ("{0:+} to maximum Life" -> "{0:+} a la vida máxima"). */
  mods: Record<string, string>
}
interface ModEntry {
  /** Orden de los marcadores en la plantilla inglesa ({1} puede ir antes que {0}). */
  order: number[]
  es: string
}
export type ModIndex = Map<string, ModEntry>

/** Números como los escriben el juego, PoB o trade: 12, -3, 1.5, (10-20), +(45-60). */
const NUM = /[+-]?(?:\(-?\d+(?:\.\d+)?--?\d+(?:\.\d+)?\)|\d+(?:\.\d+)?)/g
const PH = /[+-]?\{(\d+)(?::\+)?\}/g
const modKey = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()

/** Quita el marcado de trade/poe.ninja: [EnergyShield|Energy Shield] -> Energy Shield. */
export const plainText = (s: string) => s.replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\]/g, '$1')

export function buildModIndex(d: GameDict): ModIndex {
  const idx: ModIndex = new Map()
  for (const [enT, esT] of Object.entries(d.mods)) {
    const enLines = enT.split('\n')
    const esLines = esT.split('\n')
    const pairs = enLines.length === esLines.length ? enLines.map((l, k) => [l, esLines[k]]) : [[enT.replace(/\n/g, ' '), esT.replace(/\n/g, ' ')]]
    for (const [a, b] of pairs) {
      // Los números fijos del texto (p. ej. "Level 20") no se pueden distinguir de los valores: se saltan.
      if (/\d/.test(a.replace(PH, ''))) continue
      const order: number[] = []
      const key = modKey(a.replace(PH, (_, n: string) => (order.push(Number(n)), '#')))
      if (!key.includes(' ') || idx.has(key)) continue
      idx.set(key, { order, es: b })
    }
  }
  return idx
}

/** Textos de la interfaz del juego que rodean a algunos mods (de ClientStrings). */
export interface ModExtras {
  /** Prefijos de línea: ["Bonded:", "Chamánico:"]. */
  prefixes?: [string, string][]
  /** "Otorga la habilidad: {{0 nivel {1}}}" ({0} = habilidad, {1} = nivel). */
  grantedSkill?: string
}

/** Quita el marcado de bloques de ClientStrings: "{{0 nivel {1}}}" -> "{0} nivel {1}". */
export const unbrace = (s: string) => s.replace(/\{(\d)/g, '\u0001$1').replace(/[{}]/g, '').replace(/\u0001(\d)/g, '{$1}')

const GRANTED = /^Grants Skill: Level (\d+) (.+)$/

/** Una línea de mod en español con los mismos números; si no está en el diccionario, se devuelve tal cual. */
export function translateMod(line: string, idx: ModIndex, names: Record<string, string> = {}, extras: ModExtras = {}): string {
  const one = (l: string): string => {
    for (const [en, es] of extras.prefixes ?? []) if (l.startsWith(en + ' ')) return es + ' ' + one(l.slice(en.length + 1))
    const g = extras.grantedSkill ? GRANTED.exec(l) : null
    if (g) return unbrace(extras.grantedSkill!).replace('{0}', names[g[2]] ?? g[2]).replace('{1}', g[1])
    const nums: string[] = []
    const key = modKey(l.replace(NUM, (m) => (nums.push(m), '#')))
    const e = idx.get(key)
    if (!e || e.order.length !== nums.length) return names[l] ?? l
    const val = new Map(e.order.map((n, k) => [n, nums[k]]))
    return e.es.replace(PH, (m, n: string) => {
      const v = val.get(Number(n))
      if (v == null) return m
      // Con {0:+} o un signo delante, el número lleva su signo; si no, se quita el + que pudiera traer.
      return m.includes(':+') || /^[+-]/.test(m) ? v : v.replace(/^\+/, '')
    })
  }
  return plainText(line).split('\n').map(one).join('\n')
}
