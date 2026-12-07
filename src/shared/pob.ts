import { tr } from './i18n'
// Tipos compartidos del módulo de Path of Building (los rellena src/main/pob/bridge.lua).

export interface PobStat {
  stat: string
  label: string
  /** Formato de PoB: "d", ".1f", ".2f%%"… */
  fmt: string
  value: number
  /** Se muestra multiplicado por 100 (fracciones). */
  pc: boolean
  lowerIsBetter: boolean
}

export interface PobModLine {
  text: string
  kind: 'enchant' | 'rune' | 'implicit' | 'explicit'
  crafted?: boolean
  fractured?: boolean
  desecrated?: boolean
  mutated?: boolean
  /** PoB no sabe calcular este mod. */
  unsupported?: boolean
}

export interface PobItem {
  slot?: string
  name: string
  title?: string
  base: string
  rarity: string
  type?: string
  raw: string
  mods?: PobModLine[]
  props?: { label: string; value: string }[]
  req?: { level?: number; str?: number; dex?: number; int?: number }
  corrupted?: boolean
  /** Engarces de runa y lo que lleva cada uno ("None" = vacío). */
  sockets?: number
  runes?: string[]
}

export interface PobGem {
  name: string
  level: number
  quality: number
  enabled: boolean
  support: boolean
  /** PoB no reconoce la gema (nombre mal escrito o de otra versión). */
  unknown?: boolean
}

export interface PobSkillGroup {
  label: string
  slot?: string
  enabled: boolean
  main: boolean
  gems: PobGem[]
}

export interface PobTree {
  points: number
  keystones: string[]
  notables: string[]
  ascendancy: string[]
  nodes: number[]
  /** Todos los nodos asignados (incluido el inicio de clase). */
  alloc: number[]
  /** Pasivas de atributo elegidas (id -> Fuerza/Destreza/Inteligencia). */
  overrides: Record<string, { name: string; stats: string[] }>
  version: string
  /** Nodos asignados solo en un set de armas: id -> 1 o 2. */
  ws?: Record<string, number>
}

export interface PobTreeNode {
  id: number
  x: number
  y: number
  /** Normal, Notable, Keystone, Socket, ClassStart, AscendClassStart… */
  t: string
  n: string
  s?: string[]
  /** Ascendencia a la que pertenece. */
  a?: string
  attr?: boolean
}

export interface PobTreeGeometry {
  version: string
  nodes: PobTreeNode[]
  /** [id1, id2, radio del arco (0 = recta), sweep] */
  edges: [number, number, number, number][]
  /** minX, minY, maxX, maxY del árbol principal (sin ascendencias). */
  bounds: [number, number, number, number]
}

export interface PobPoints {
  /** Puntos de pasiva normales gastados. */
  used: number
  /** Puntos que tiene un personaje de este nivel (con las misiones hechas). */
  available: number
  max: number
  asc: number
  ascMax: number
  ws1: number
  ws2: number
  wsMax: number
}

export interface PobSummary {
  className: string
  ascendancy: string
  level: number
  mainSkill: string | null
  /** Índice (desde 1) del grupo de gemas principal. */
  mainGroup?: number
  stats: PobStat[]
  minionStats: PobStat[]
  items: PobItem[]
  skills: PobSkillGroup[]
  tree: PobTree
  /** Valores del calculador para el diagnóstico (Life, FireResist, MissingFireResist…). */
  raw?: Record<string, number>
  points?: PobPoints
  /** Engarces de joya asignados sin joya. */
  emptySockets?: number
  /** Avisos de la barra de PoB (en inglés). */
  warnings?: string[]
  /** Joyas en el árbol: id del nodo -> objeto. */
  jewels?: Record<string, PobItem>
  skillType?: 'attack' | 'spell'
  /** Set de armas activo (1 o 2) y si hay algo en el segundo. */
  weaponSet?: { active: 1 | 2; has2: boolean }
  /** Notas de la build (pestaña Notes de PoB). */
  notes?: string
}

/** Cambios que se pueden hacer a una build en el motor. */
export type PobEditOp =
  | { op: 'alloc'; id: number; mode?: 0 | 1 | 2 }
  | { op: 'dealloc'; id: number }
  | { op: 'attribute'; id: number; index: 1 | 2 | 3 }
  | { op: 'resetTree' }
  | { op: 'ascendancy'; name: string }
  | { op: 'level'; value: number }
  | { op: 'mainGroup'; group: number }
  | { op: 'groupEnabled'; group: number; enabled: boolean }
  | { op: 'gem'; group: number; gem: number; enabled?: boolean; level?: number; quality?: number }
  | { op: 'addGem'; group?: number; id?: string; name?: string; level?: number }
  | { op: 'removeGem'; group: number; gem: number }
  | { op: 'removeGroup'; group: number }
  | { op: 'setItem'; slot?: string; node?: number; raw: string }
  | { op: 'removeItem'; slot?: string; node?: number }
  | { op: 'config'; var: string; value: boolean | number | string | null }
  | { op: 'setRunes'; slot: string; runes: string[]; sockets?: number }
  | { op: 'weaponSet'; set: 1 | 2 }
  | { op: 'notes'; text: string }

export interface PobEditResult {
  xml: string
  summary: PobSummary
}

export interface PobNodePreview {
  alloc: boolean
  reachable: boolean
  /** Nodos que se asignarían (o se quitarían) con él. */
  path: number[]
  node?: PobChange[]
  total?: PobChange[]
}

export interface PobGemInfo {
  id: string
  name: string
  support: boolean
  attr?: 'str' | 'dex' | 'int'
  spirit?: boolean
  tier?: number
}

export interface PobConfigOption {
  var: string
  type: 'check' | 'list' | 'count' | 'integer' | 'countAllowZero' | 'float'
  label: string
  value?: boolean | number | string
  default?: boolean | number | string
  placeholder?: number | string
  list?: { val: number | string; label: string }[]
  tooltip?: string
}

export interface PobConfigSection {
  name: string
  options: PobConfigOption[]
}

export interface PobClassInfo {
  name: string
  ascendancies: string[]
}

export interface PobChange {
  stat: string
  label: string
  fmt: string
  before: number
  after: number
  diff: number
  pc: boolean
  better: boolean
}

export interface PobSlotCompare {
  slot: string
  current: PobItem | null
  changes: PobChange[]
  minionChanges?: PobChange[]
}

export interface PobItemCompare {
  item: PobItem
  slots: PobSlotCompare[]
}

export interface PobEngineStatus {
  version: string | null
  root: string | null
  busy: boolean
  progress: number | null
  error: string | null
  latest: string | null
}

/** Build guardada en la app: el XML de PoB y de dónde salió. */
export interface SavedBuild {
  xml: string
  label: string
  source: string
  importedAt: number
}

/** Formatea un valor con el formato de PoB ("d", ".1f", ".2f%%", ".1fm"…). */
export function formatPob(value: number, fmt: string, pc = false, sign = false): string {
  const v = pc ? value * 100 : value
  const m = /^([+]?)(?:\.(\d+))?([df])(.*)$/.exec(fmt.replace('%%', '%'))
  const decimals = m ? (m[3] === 'd' ? 0 : Number(m[2] ?? 0)) : 1
  const suffix = m ? m[4] : ''
  const abs = Math.abs(v)
  const num = abs.toLocaleString('es-ES', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  const s = (v < 0 ? '-' : sign ? '+' : '') + num
  return s + suffix
}

/** Qué se quiere mejorar en las recomendaciones. */
export type PobKpi = 'dps' | 'ehp' | 'life' | 'es' | 'res' | 'maxhit' | 'balanced'

export const KPI_OPTIONS: { id: PobKpi; label: string; hint: string }[] = [
  { id: 'dps', label: tr('Daño (DPS)'), hint: tr('DPS total de la habilidad principal') },
  { id: 'ehp', label: 'EHP', hint: 'Vida efectiva frente a golpes' },
  { id: 'res', label: tr('Resistencias'), hint: tr('Puntos de resistencia (fuego, hielo, rayo, caos) hasta el máximo') },
  { id: 'life', label: tr('Vida'), hint: tr('Vida máxima') },
  { id: 'es', label: tr('Escudo de energía'), hint: tr('Escudo de energía máximo') },
  { id: 'maxhit', label: tr('Golpe máximo'), hint: tr('El golpe más grande que aguantas') },
  { id: 'balanced', label: tr('Equilibrado'), hint: tr('Mitad daño, mitad EHP') },
]

export interface PobRecoMod {
  id: string
  text: string
  value: number
  /** Ganancia del KPI (ratio: 0,1 = +10 %; resistencias: puntos). */
  gain: number
  /** Peso para la búsqueda ponderada del trade (ganancia por punto del mod). */
  weight: number
}

export interface PobRecoSlot {
  slot: string
  /** Categoría del trade (armour.helmet, weapon.bow…). */
  category: string
  current: PobItem | null
  /** Lo que aporta tu objeto actual frente a un hueco vacío. */
  currentGain: number
  /** Lo que aportaría un objeto con los 6 mejores mods (estimación). */
  idealGain: number
  mods: PobRecoMod[]
}

export interface PobRecommend {
  kpi: PobKpi
  /** Valor actual del KPI (DPS, EHP…; en resistencias, la suma). */
  current: number
  slots: PobRecoSlot[]
  guide: { slot: string; gain: number; item: PobItem }[]
}

/** Ganancia legible: "+12,3 %" o "+30 % res". */
export function formatGain(kpi: PobKpi, gain: number): string {
  const sign = gain > 0 ? '+' : gain < 0 ? '−' : ''
  const abs = Math.abs(gain)
  if (kpi === 'res') return `${sign}${abs.toLocaleString('es-ES', { maximumFractionDigits: 0 })} % res`
  return `${sign}${(abs * 100).toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
}

/** Lista de mods del trade: textos o, en la API nueva, objetos con `description`. */
function tradeMods(list: unknown): string[] {
  return Array.isArray(list) ? list.map((m) => (typeof m === 'string' ? m : String((m as any)?.description ?? (m as any)?.text ?? ''))).filter(Boolean) : []
}

/** Texto estilo "copiar del juego" de un resultado de /api/trade2/fetch, para que PoB lo lea. */
export function tradeItemToText(item: any): string {
  const rarity = String(item.rarity ?? (item.frameType === 3 ? 'Unique' : item.frameType === 2 ? 'Rare' : item.frameType === 1 ? 'Magic' : 'Normal'))
  const lines = [`Rarity: ${rarity}`]
  if (item.name) lines.push(item.name)
  lines.push(item.typeLine ?? item.baseType)
  const quality = (item.properties ?? []).find((p: any) => /Quality/.test(String(p.name)))
  const q = quality?.values?.[0]?.[0]
  if (q) lines.push(`Quality: ${q}`)
  if (item.ilvl) lines.push(`Item Level: ${item.ilvl}`)
  const runes = tradeMods(item.runeMods)
  const implicits = [...tradeMods(item.enchantMods), ...runes, ...tradeMods(item.implicitMods)]
  lines.push(`Implicits: ${implicits.length}`)
  for (const m of tradeMods(item.enchantMods)) lines.push(`{enchant}${m}`)
  for (const m of runes) lines.push(`{rune}${m}`)
  for (const m of tradeMods(item.implicitMods)) lines.push(m)
  for (const m of tradeMods(item.fracturedMods)) lines.push(`{fractured}${m}`)
  for (const m of tradeMods(item.explicitMods)) lines.push(m)
  for (const m of tradeMods(item.desecratedMods)) lines.push(`{desecrated}${m}`)
  for (const m of tradeMods(item.craftedMods)) lines.push(`{crafted}${m}`)
  if (item.corrupted) lines.push('Corrupted')
  return lines.map(cleanTradeText).join('\n')
}

/** Los textos del trade llevan marcas tipo [Resistances|Fire Resistance]: se deja el texto visible. */
export function cleanTradeText(s: string): string {
  return s.replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\]/g, '$1')
}

/** Resultado del trade convertido a PobItem para el tooltip. */
export function tradeItemToPob(item: any): PobItem {
  const rarity = String(item.rarity ?? 'Rare').toUpperCase()
  const m = (list: unknown, kind: PobModLine['kind'], extra: Partial<PobModLine> = {}) =>
    tradeMods(list).map((text) => ({ text: cleanTradeText(text), kind, ...extra }))
  const REQ: Record<string, keyof NonNullable<PobItem['req']>> = { Level: 'level', Str: 'str', Dex: 'dex', Int: 'int', Strength: 'str', Dexterity: 'dex', Intelligence: 'int' }
  const req: NonNullable<PobItem['req']> = {}
  for (const r of item.requirements ?? []) {
    const k = REQ[cleanTradeText(String(r.name))]
    const v = Number(String(r.values?.[0]?.[0] ?? '').replace(/\D/g, ''))
    if (k && v) req[k] = v
  }
  return {
    name: [item.name, item.typeLine].filter(Boolean).join(', '),
    // Los mágicos no tienen nombre: su typeLine es "prefijo + base + sufijo".
    title: item.name || (rarity === 'MAGIC' ? item.typeLine : undefined),
    base: item.baseType ?? item.typeLine ?? '',
    rarity,
    raw: tradeItemToText(item),
    mods: [
      ...m(item.enchantMods, 'enchant'), ...m(item.runeMods, 'rune'), ...m(item.implicitMods, 'implicit'),
      ...m(item.fracturedMods, 'explicit', { fractured: true }), ...m(item.explicitMods, 'explicit'),
      ...m(item.desecratedMods, 'explicit', { desecrated: true }), ...m(item.craftedMods, 'explicit', { crafted: true }),
    ],
    props: (item.properties ?? [])
      .filter((p: any) => p.values?.length)
      .map((p: any) => ({ label: cleanTradeText(String(p.name)), value: p.values.map((v: any) => v[0]).join(', ') })),
    req,
    corrupted: !!item.corrupted,
  }
}

/** De dónde sale una parte de una stat (pestaña Cálculos). */
export interface PobCalcSource {
  kind: 'item' | 'tree' | 'skill' | 'quest' | 'base' | 'other'
  name: string
  /** Hueco del objeto o tipo de nodo (keystone, notable, ascendancy, node). */
  where?: string
  type: 'BASE' | 'INC' | 'MORE'
  value: number
}
export interface PobCalcStat {
  stat: string
  base: number
  inc: number
  more: number
  total: number
  sources: PobCalcSource[]
}
export interface PobCalcs {
  mainSkill?: string
  damage: { total: number; average: number; hand?: boolean; types: { type: string; min: number; max: number; avg: number }[] }
  stats: PobCalcStat[]
  defence: {
    life: number; es: number; ward: number; mana: number; ehp: number; pdr: number; evade: number
    block: number; spellBlock: number; deflect: number; maxPhys: number; maxEle: number; maxChaos: number
  }
  unparsed: { total: number; bad: { where: string; line: string }[] }
}
export interface PobWhatIfPoint { level: number; dps: number; ehp: number }
export interface PobWhatIf {
  base: { dps: number; ehp: number }
  gemName?: string
  gemLevel?: number
  gem: PobWhatIfPoint[]
  charLevel: number
  char: PobWhatIfPoint[]
  scenarios: { id: 'mob' | 'boss' | 'pinnacle' | 'uber' | 'noCharges' | 'fullCharges'; dps: number; ehp: number }[]
}

/** Un único que cabe en un hueco y cuánto cambia la build al equiparlo (en % o puntos). */
export interface PobUniqueAdvice {
  name: string
  base: string
  type?: string
  req: number
  canUse: boolean
  raw: string
  lines: string[]
  dps: number
  ehp: number
  life: number
  es: number
  res: number
}

/** Una runa o núcleo de alma y lo que cambia al ponerla en el engarce elegido. */
export interface PobRuneOption {
  name: string
  kind: 'Rune' | 'SoulCore' | string
  lines: string[]
  dps: number
  ehp: number
  life: number
  es: number
  res: number
}
export interface PobRuneOptions {
  sockets: number
  runes: string[]
  index: number
  options: PobRuneOption[]
}

/** DPS de cada grupo como habilidad principal y lo que aporta cada soporte (% de DPS que se pierde al quitarlo). */
export interface PobGemInsights {
  groups: { group: number; dps: number }[]
  supports: { group: number; list: { gem: number; pct: number }[] }[]
}
