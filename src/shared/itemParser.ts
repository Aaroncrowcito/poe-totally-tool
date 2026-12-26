import { tr } from './i18n'
// Parser del texto que PoE2 copia al portapapeles con Ctrl+C / Ctrl+Alt+C.
// Puro y sin dependencias para poder testearlo con muestras reales.

export type Rarity = 'Normal' | 'Magic' | 'Rare' | 'Unique' | 'Currency' | 'Gem' | 'Unknown'

export type ModSource =
  | 'explicit'
  | 'implicit'
  | 'rune'
  | 'enchant'
  | 'crafted'
  | 'desecrated'
  | 'fractured'

export interface ParsedMod {
  /** Línea tal como se muestra, sin rangos ni sufijos (implicit), (rune)… */
  text: string
  /** Texto con los números sustituidos por '#', para buscar el stat en trade. */
  template: string
  /** Valores numéricos en orden de aparición. */
  values: number[]
  /** Rango del tier de cada valor (solo con Ctrl+Alt+C): "+35(30-40)" -> [30, 40]. */
  ranges?: ([number, number] | undefined)[]
  source: ModSource
  /** Info opcional de Ctrl+Alt+C: "Prefix", "Suffix", tier… */
  affix?: 'prefix' | 'suffix'
  tier?: number
  /** Nombre del afijo de Ctrl+Alt+C ("Hale", "of the Lynx"). */
  affixName?: string
  /** Las líneas de un mismo mod (bajo la misma cabecera { }) comparten número. */
  header?: number
  /** Etiquetas de la cabecera de Ctrl+Alt+C ("Elemental, Fire, Resistance"), en minúsculas. */
  tags?: string[]
}

export interface ParsedItem {
  itemClass: string
  rarity: Rarity
  name: string
  baseType: string
  /** La base se ha comprobado con la lista de trade (en los mágicos el nombre lleva los afijos). */
  baseKnown?: boolean
  itemLevel?: number
  quality?: number
  stackSize?: number
  waystoneTier?: number
  gemLevel?: number
  corrupted: boolean
  unidentified: boolean
  /** Tier de los objetos sin identificar, si el juego lo pone. */
  unidentifiedTier?: number
  mirrored: boolean
  sockets?: number
  /** Daño de las armas (mín.-máx. de cada línea) y ataques por segundo. */
  damage?: { physical?: [number, number]; elemental: [number, number][]; chaos?: [number, number] }
  aps?: number
  mods: ParsedMod[]
  /** Líneas sin números ni cabecera: pueden ser mods ("Grants … Affinity") o texto descriptivo. */
  loose?: ParsedMod[]
  /** Propiedades defensivas/ofensivas: "Armour" -> 500 */
  properties: Record<string, number>
  raw: string
}

const SEPARATOR = '--------'
const SOURCE_SUFFIX = /\s*\((implicit|rune|enchant|crafted|desecrated|fractured)\)\s*$/i
const IGNORED_SUFFIX = /\s*\((augmented|unmet)\)\s*$/i
const RANGE = /(\d+(?:\.\d+)?)\(\s*-?\d+(?:\.\d+)?\s*-\s*-?\d+(?:\.\d+)?\s*\)/g
const SINGLE_RANGE = /(\d+(?:\.\d+)?)\(\s*-?\d+(?:\.\d+)?\s*\)/g
/** Coletilla de Ctrl+Alt+C en los mods que la calidad o los catalizadores no escalan. */
const UNSCALABLE = /\s*[—–-]\s*Unscalable Value\s*$/i
/** Opciones de un mod sin números, pegadas a la palabra: "Lesser Aegis Affinity(...)". No toca "(s)" ni "(implicit)". */
const TEXT_OPTIONS = /(?<=[a-z'])\((?!s\))[^()]*\)/gi
const NUMBER = /-?\d+(?:\.\d+)?/g

export class ItemParseError extends Error {}

export function looksLikeItem(text: string): boolean {
  return /^(Item Class|Rarity):/m.test(text)
}

function normaliseNumberText(line: string): string {
  // "+35(30-40) to maximum Life" -> "+35 to maximum Life"
  // PoE usa a veces el signo menos tipográfico.
  // Los mods de valor fijo traen un rango de un solo número: "+50(50)%" -> "+50%".
  return line.replace(RANGE, '$1').replace(SINGLE_RANGE, '$1').replace(/−/g, '-').trim()
}

/** Rango de cada número de la línea, en orden ("+35(30-40) to …" -> [[30, 40]]). */
function lineRanges(line: string): ([number, number] | undefined)[] {
  const out: ([number, number] | undefined)[] = []
  const re = /(\d+(?:\.\d+)?)(?:\(\s*(-?\d+(?:\.\d+)?)(?:\s*-\s*(-?\d+(?:\.\d+)?))?\s*\))?/g
  for (const m of line.replace(/−/g, '-').matchAll(re)) {
    out.push(m[2] != null ? [Number(m[2]), Number(m[3] ?? m[2])] : undefined)
  }
  return out
}

const range = (s: string): [number, number] | undefined => {
  const m = /(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/.exec(s)
  return m ? [Number(m[1]), Number(m[2])] : undefined
}

export function toTemplate(text: string): { template: string; values: number[] } {
  const values: number[] = []
  // "+35" / "-10" -> "+#" (así aparecen los stats en trade: "+# to maximum Life").
  const template = text.replace(/([+-]?)(\d+(?:\.\d+)?)/g, (_m, sign: string, num: string) => {
    values.push(sign === '-' ? -Number(num) : Number(num))
    return sign ? '+#' : '#'
  })
  return { template, values }
}

function parseRarity(value: string): Rarity {
  const v = value.trim() as Rarity
  return ['Normal', 'Magic', 'Rare', 'Unique', 'Currency', 'Gem'].includes(v) ? v : 'Unknown'
}

export function parseItem(rawText: string): ParsedItem {
  const raw = rawText.replace(/\r\n/g, '\n').trim()
  if (!looksLikeItem(raw)) throw new ItemParseError(tr('El portapapeles no contiene un objeto de PoE2'))

  const sections = raw
    .split(new RegExp(`^${SEPARATOR}$`, 'm'))
    .map((s) => s.split('\n').map((l) => l.trim()).filter(Boolean))
    .filter((s) => s.length > 0)

  const header = sections[0]
  const item: ParsedItem = {
    itemClass: '',
    rarity: 'Unknown',
    name: '',
    baseType: '',
    corrupted: false,
    unidentified: false,
    mirrored: false,
    mods: [],
    properties: {},
    raw,
  }

  const nameLines: string[] = []
  for (const line of header) {
    if (line.startsWith('Item Class:')) item.itemClass = line.slice('Item Class:'.length).trim()
    else if (line.startsWith('Rarity:')) item.rarity = parseRarity(line.slice('Rarity:'.length))
    else nameLines.push(line)
  }
  if (nameLines.length >= 2) {
    item.name = nameLines[0]
    item.baseType = nameLines[1]
  } else {
    item.name = nameLines[0] ?? ''
    item.baseType = nameLines[0] ?? ''
  }

  let pendingAffix: { affix?: 'prefix' | 'suffix'; tier?: number; name?: string; tags?: string[]; implicit?: boolean; idx: number } | null = null
  let headers = 0

  for (const section of sections.slice(1)) {
    let sectionHasMods = false
    const sectionMods: ParsedMod[] = []

    for (const rawLine of section) {
      const line = rawLine.startsWith('{') ? rawLine : rawLine.replace(UNSCALABLE, '').replace(TEXT_OPTIONS, '')
      // Cabeceras de modificador de Ctrl+Alt+C: { Prefix Modifier "Hale" (Tier: 5) — Life }
      if (line.startsWith('{')) {
        const affix = /Prefix/i.test(line) ? 'prefix' : /Suffix/i.test(line) ? 'suffix' : undefined
        const tierMatch = /(?:Tier|Rank):\s*(\d+)/i.exec(line)
        const nameMatch = /"([^"]+)"/.exec(line)
        const tags = /[—–]\s*([^}]*?)\s*(?:[—–][^}]*)?\}/.exec(line)?.[1].split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)
        pendingAffix = { affix, tier: tierMatch ? Number(tierMatch[1]) : undefined, name: nameMatch?.[1], tags, implicit: /Implicit Modifier/i.test(line), idx: ++headers }
        sectionHasMods = true
        continue
      }

      const kv = /^([A-Za-z' ]+):\s*(.*)$/.exec(line)
      if (kv) {
        const key = kv[1].trim()
        const value = kv[2].replace(IGNORED_SUFFIX, '').trim()
        const num = Number((value.match(NUMBER) ?? [])[0])
        switch (key) {
          case 'Item Level':
            item.itemLevel = num
            continue
          case 'Quality':
            item.quality = num
            continue
          case 'Stack Size':
            item.stackSize = num
            continue
          case 'Waystone Tier':
            item.waystoneTier = num
            continue
          case 'Level':
            if (item.rarity === 'Gem') item.gemLevel = num
            continue
          case 'Sockets':
            item.sockets = value.split(/\s+/).filter(Boolean).length
            continue
          // Armas: "Physical Damage: 41-76 (augmented)", "Fire Damage: 5-10" o
          // "Elemental Damage: 5-10 (augmented), 3-30 (augmented)".
          case 'Physical Damage':
            item.damage ??= { elemental: [] }
            item.damage.physical = range(value)
            continue
          case 'Elemental Damage':
          case 'Fire Damage':
          case 'Cold Damage':
          case 'Lightning Damage': {
            item.damage ??= { elemental: [] }
            for (const part of kv[2].split(',')) {
              const r = range(part)
              if (r) item.damage.elemental.push(r)
            }
            continue
          }
          case 'Chaos Damage':
            item.damage ??= { elemental: [] }
            item.damage.chaos = range(value)
            continue
          case 'Attacks per Second':
            item.aps = num
            continue
          case 'Requires':
          case 'Requirements':
          case 'Note':
            continue
          default:
            if (!Number.isNaN(num) && !/\(implicit|rune|enchant\)/.test(line)) {
              item.properties[key] = num
              continue
            }
        }
      }

      if (line === 'Corrupted') { item.corrupted = true; continue }
      if (/^Unidentified\b/.test(line)) {
        item.unidentified = true
        const tier = /Tier:?\s*(\d+)/i.exec(line)
        if (tier) item.unidentifiedTier = Number(tier[1])
        continue
      }
      if (line === 'Mirrored') { item.mirrored = true; continue }

      // Línea de modificador.
      const sourceMatch = SOURCE_SUFFIX.exec(line)
      const source = (sourceMatch?.[1].toLowerCase() as ModSource | undefined) ?? (pendingAffix?.implicit ? 'implicit' : 'explicit')
      const cleaned = normaliseNumberText(line.replace(SOURCE_SUFFIX, ''))
      if (!/[a-z]/i.test(cleaned)) continue
      const { template, values } = toTemplate(cleaned)
      const mod: ParsedMod = { text: cleaned, template, values, source }
      const ranges = lineRanges(line.replace(SOURCE_SUFFIX, ''))
      if (ranges.length === values.length && ranges.some(Boolean)) mod.ranges = ranges
      if (pendingAffix) {
        mod.affix = pendingAffix.affix
        mod.tier = pendingAffix.tier
        mod.affixName = pendingAffix.name
        mod.header = pendingAffix.idx
        if (pendingAffix.tags?.length) mod.tags = pendingAffix.tags
      }
      sectionMods.push(mod)
    }

    // Implícitos de varias líneas (tablillas): el juego pone "(implicit)" solo en la última.
    for (let i = sectionMods.length - 2; i >= 0; i--) {
      const [m, next] = [sectionMods[i], sectionMods[i + 1]]
      if (next.source === 'implicit' && m.source === 'explicit' && m.header === next.header) m.source = 'implicit'
    }

    // Una sección solo cuenta como mods si tiene cabeceras { } o líneas con números/sufijos,
    // para no confundir texto descriptivo (flavour text) con mods.
    const looksLikeMods =
      sectionHasMods ||
      sectionMods.some((m) => m.values.length > 0 || m.source !== 'explicit')
    if (looksLikeMods && item.rarity !== 'Currency' && item.rarity !== 'Gem') {
      item.mods.push(...sectionMods)
    } else if (sectionMods.length && item.rarity !== 'Currency' && item.rarity !== 'Gem') {
      item.loose = [...(item.loose ?? []), ...sectionMods]
    }
    pendingAffix = null
  }
  if (item.waystoneTier == null && /^Waystones?$/.test(item.itemClass)) {
    const tier = /\(Tier (\d+)\)/.exec(item.baseType)
    if (tier) item.waystoneTier = Number(tier[1])
  }

  return item
}
