import { tr } from './i18n'
// Economía: categorías y filas de precios de poe.ninja (PoE2), compartidas por el proceso principal y la ventana.

export type MarketSource = 'exchange' | 'stash'

export interface MarketCategory {
  /** Tipo que usa la API de poe.ninja. */
  type: string
  label: string
  group: 'General' | 'Equipo' | 'Atlas'
  source: MarketSource
  /** Página de la categoría en poe.ninja (para abrirla en el navegador). */
  slug: string
}

export const MARKET_CATEGORIES: MarketCategory[] = [
  { type: 'Currency', label: tr('Moneda'), group: 'General', source: 'exchange', slug: 'currency' },
  { type: 'Fragments', label: tr('Fragmentos'), group: 'General', source: 'exchange', slug: 'fragments' },
  { type: 'Abyss', label: tr('Huesos abisales'), group: 'General', source: 'exchange', slug: 'abyssal-bones' },
  { type: 'UncutGems', label: tr('Gemas sin tallar'), group: 'General', source: 'exchange', slug: 'uncut-gems' },
  { type: 'LineageSupportGems', label: tr('Gemas de linaje'), group: 'General', source: 'exchange', slug: 'lineage-support-gems' },
  { type: 'Essences', label: tr('Esencias'), group: 'General', source: 'exchange', slug: 'essences' },
  { type: 'SoulCores', label: tr('Núcleos de alma'), group: 'General', source: 'exchange', slug: 'soul-cores' },
  { type: 'Idols', label: tr('Ídolos'), group: 'General', source: 'exchange', slug: 'idols' },
  { type: 'Runes', label: tr('Runas'), group: 'General', source: 'exchange', slug: 'runes' },
  { type: 'Ritual', label: tr('Augurios'), group: 'General', source: 'exchange', slug: 'omens' },
  { type: 'Expedition', label: tr('Expedición'), group: 'General', source: 'exchange', slug: 'expedition' },
  { type: 'Delirium', label: tr('Emociones líquidas'), group: 'General', source: 'exchange', slug: 'liquid-emotions' },
  { type: 'Breach', label: tr('Catalizadores'), group: 'General', source: 'exchange', slug: 'catalysts' },
  { type: 'Verisium', label: 'Verisium', group: 'General', source: 'exchange', slug: 'verisium' },
  { type: 'UniqueWeapons', label: tr('Armas únicas'), group: 'Equipo', source: 'stash', slug: 'unique-weapons' },
  { type: 'UniqueArmours', label: tr('Armaduras únicas'), group: 'Equipo', source: 'stash', slug: 'unique-armours' },
  { type: 'UniqueAccessories', label: tr('Accesorios únicos'), group: 'Equipo', source: 'stash', slug: 'unique-accessories' },
  { type: 'UniqueFlasks', label: tr('Frascos únicos'), group: 'Equipo', source: 'stash', slug: 'unique-flasks' },
  { type: 'UniqueCharms', label: tr('Fetiches únicos'), group: 'Equipo', source: 'stash', slug: 'unique-charms' },
  { type: 'UniqueJewels', label: tr('Joyas únicas'), group: 'Equipo', source: 'stash', slug: 'unique-jewels' },
  { type: 'UniqueRelics', label: tr('Reliquias únicas'), group: 'Equipo', source: 'stash', slug: 'unique-relics' },
  { type: 'UniqueTablets', label: tr('Tablillas únicas'), group: 'Atlas', source: 'stash', slug: 'unique-tablets' },
  { type: 'PrecursorTablets', label: tr('Tablillas precursoras'), group: 'Atlas', source: 'stash', slug: 'precursor-tablets' },
]

export interface MarketRow {
  id: string
  name: string
  /** Base del único (solo en equipo y tablillas). */
  base?: string
  icon: string
  /** Precio en divinas. */
  value: number
  /** Variación en los últimos 7 días, en %. */
  change: number
  /** Variación acumulada de cada día (7 puntos, puede faltar alguno). */
  spark: (number | null)[]
  /** Volumen por hora, en divinas (mercado de intercambio). */
  volume?: number
  /** Moneda con la que más se cambia y cuántas se dan por una divina (o al revés, según poe.ninja). */
  popular?: { currency: string; rate: number }
  /** Anuncios en trade (únicos): con muy pocos el precio no es fiable. */
  listings?: number
  corrupted?: boolean
  category?: string
  level?: number
  mods?: string[]
  flavour?: string
  detailsId?: string
}

export interface MarketOverview {
  type: string
  /** Exaltadas y caos por divina. */
  rates: { exalted: number; chaos: number }
  /** Iconos de la moneda de referencia (divina, exaltada, caos). */
  currencyIcons: Record<string, string>
  rows: MarketRow[]
  fetchedAt: number
}
