// Qué le haría al objeto una runa o un catalizador antes de gastarlo. Puro: los datos de las runas
// vienen del motor de Path of Building y los precios de poe.ninja.

import { toTemplate, type ParsedItem } from './itemParser'
import { isArmour, isWeapon, itemProps, pseudos } from './priceCheck'
import { tr } from './i18n'

export interface RuneData {
  name: string
  kind: string
  /** Tipo de objeto ("weapon", "armour", "helmet"…) -> líneas que da. */
  types: Record<string, string[]>
}
export interface AugmentRow {
  name: string
  lines: string[]
  /** Cambio de lo que se busca en trade: DPS, defensas, resistencias o vida. */
  effect?: { label: string; from: number; to: number }
  /** Precio en exaltadas. */
  ex?: number
}

const SPECIFIC: Record<string, string> = {
  Bows: 'bow', Crossbows: 'crossbow', Wands: 'wand', Staves: 'staff', Quarterstaves: 'quarterstaff', Sceptres: 'sceptre',
  'One Hand Maces': 'one hand mace', 'Two Hand Maces': 'two hand mace', Spears: 'spear', Talismans: 'talisman',
  Helmets: 'helmet', 'Body Armours': 'body armour', Gloves: 'gloves', Boots: 'boots', Shields: 'shield', Bucklers: 'buckler', Foci: 'focus',
}
/** Tipos de runa que valen para el objeto: el general (arma, armadura, conjuro) y el suyo. */
export function augmentTypes(item: ParsedItem): string[] {
  const own = SPECIFIC[item.itemClass]
  if (!own) return []
  const general = /^(wand|staff|sceptre)$/.test(own) ? 'caster' : /^(helmet|body armour|gloves|boots|shield|buckler|focus)$/.test(own) ? 'armour' : 'weapon'
  return [general, own]
}
export const canSocketRunes = (item: ParsedItem) => !!item.sockets && !item.mirrored && augmentTypes(item).length > 0

const round1 = (n: number) => Math.round(n * 10) / 10
const mid = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length

function lineEffect(item: ParsedItem, line: string): AugmentRow['effect'] {
  const { template, values } = toTemplate(line)
  const props = itemProps(item)
  const inc = (word: RegExp) =>
    item.mods.filter((m) => /^#% increased /.test(m.template) && word.test(m.template)).reduce((s, m) => s + (m.values[0] ?? 0), 0)
  if (isWeapon(item) && props.dps) {
    const phys = inc(/^#% increased Physical Damage$/)
    let add = 0
    if (template === '#% increased Physical Damage') add = ((props.pdps ?? 0) * values[0]) / (100 + phys)
    else if (/^Adds # to # (Fire|Cold|Lightning|Chaos) Damage$/.test(template)) add = mid(values) * item.aps!
    // Los "increased" y la calidad del arma también suben el daño físico añadido.
    else if (template === 'Adds # to # Physical Damage') add = mid(values) * (1 + phys / 100) * 1.2 * item.aps!
    else if (template === '#% increased Attack Speed') add = (props.dps * values[0]) / (100 + inc(/^#% increased Attack Speed$/))
    if (add) return { label: 'DPS', from: props.dps, to: round1(props.dps + add) }
  }
  if (isArmour(item) && template === '#% increased Armour, Evasion and Energy Shield') {
    const total = (props.ar ?? 0) + (props.ev ?? 0) + (props.es ?? 0)
    const now = inc(/Armour|Evasion|Energy Shield/)
    if (total) return { label: tr('Defensas'), from: total, to: Math.round(total * (1 + values[0] / (100 + now))) }
  }
  const p = pseudos([{ text: line, template, values, source: 'rune' }]).find((x) => !x.noMin)
  if (!p) return undefined
  const from = pseudos(item.mods).find((x) => x.id === p.id)?.total ?? 0
  return { label: p.label, from, to: round1(from + p.total) }
}

/** Orden: lo que sube el DPS o las defensas, luego lo que suma a un total que ya tienes y después el resto. */
const gain = (r: AugmentRow) => {
  if (!r.effect) return 0
  const { label, from, to } = r.effect
  const rel = from > 0 ? (to - from) / from : 0
  return label === 'DPS' || label === tr('Defensas') ? 100 + rel : from > 0 ? 10 + rel : 1
}

/** Lo que daría cada runa en un engarce libre. Primero las que cambian algo que se busca, de más a menos. */
export function runeRows(item: ParsedItem, runes: RuneData[], prices: Record<string, number>): AugmentRow[] {
  const types = augmentTypes(item)
  return runes
    .map((r): AugmentRow | null => {
      // Las líneas "Bonded" solo valen para una ascendencia.
      const lines = types.flatMap((t) => r.types[t] ?? []).filter((l) => !l.startsWith('Bonded:'))
      if (!lines.length) return null
      // Con un "less"/"more" de por medio, el DPS del arma no dice lo que ganas.
      const effect = lines.some((l) => /\b(less|more)\b/.test(l)) ? undefined : lines.map((l) => lineEffect(item, l)).find(Boolean)
      return { name: r.name, lines, effect, ex: prices[r.name] }
    })
    .filter((r): r is AugmentRow => !!r)
    .sort((a, b) => gain(b) - gain(a) || (b.ex ?? 0) - (a.ex ?? 0))
}

/** Catalizador -> etiquetas de los mods que sube. */
const CATALYSTS: Record<string, string[]> = {
  'Flesh Catalyst': ['life'],
  'Neural Catalyst': ['mana'],
  'Carapace Catalyst': ['defences', 'armour', 'evasion', 'energy shield'],
  "Uul-Netol's Catalyst": ['physical'],
  "Xoph's Catalyst": ['fire'],
  "Tul's Catalyst": ['cold'],
  "Esh's Catalyst": ['lightning'],
  "Chayula's Catalyst": ['chaos'],
  'Reaver Catalyst': ['attack'],
  'Sibilant Catalyst': ['caster'],
  'Skittering Catalyst': ['speed'],
  'Adaptive Catalyst': ['attribute'],
  'Necrotic Catalyst': ['minion'],
}
/** Anillos y amuletos sin corromper y sin calidad (con calidad, los números ya la llevan puesta). */
export const canUseCatalyst = (item: ParsedItem) =>
  /^(Rings|Amulets)$/.test(item.itemClass) && !item.corrupted && !item.mirrored && !item.unidentified && !item.quality && item.mods.some((m) => m.tags?.length)

/** Mods del objeto con un 20 % de calidad de cada catalizador (solo los que le suben alguno). */
export function catalystRows(item: ParsedItem, prices: Record<string, number>): AugmentRow[] {
  return Object.entries(CATALYSTS)
    .map(([name, tags]) => {
      const mods = item.mods.filter((m) => m.source !== 'implicit' && m.values.length && m.tags?.some((t) => tags.includes(t)))
      const lines = mods.map((m) => {
        let i = 0
        return m.text.replace(/\d+(?:\.\d+)?/g, (n) => {
          const v = Math.abs(m.values[i++]) * 1.2
          return `${n}→${Number.isInteger(Number(n)) ? Math.floor(v + 1e-9) : round1(v)}`
        })
      })
      return { name, lines, ex: prices[name] }
    })
    .filter((r) => r.lines.length)
    .sort((a, b) => b.lines.length - a.lines.length)
}
