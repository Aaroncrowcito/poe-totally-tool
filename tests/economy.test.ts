import { describe, expect, it } from 'vitest'
import fixtures from './fixtures/trade-items.json'
import {
  accountQuery,
  estimateFromListings,
  fmtEx,
  fromTrade,
  ninjaKey,
  ninjaValue,
  normalizeAccount,
  plainText,
  profitPerHour,
  similarQuery,
  summarise,
  tabKind,
  toExalted,
  validAccount,
  type EcoItem,
} from '../src/shared/economy'

const prices = { 'Exalted Orb': 1, 'Divine Orb': 200, 'Chaos Orb': 10, 'Orb of Augmentation': 0.1, 'Uncut Skill Gem (Level 19)': 50 }

describe('economía', () => {
  it('lee una pila de moneda de trade', () => {
    const i = fromTrade(fixtures.currency)!
    expect(i.typeLine).toBe('Divine Orb')
    expect(i.rarity).toBe('Currency')
    expect(i.stack).toBe(224)
    expect(i.tab).toBe('7')
    expect(ninjaValue(i, prices)).toBe(200)
  })

  it('lee un raro con los ids de trade de sus mods', () => {
    const i = fromTrade(fixtures.rare)!
    expect(i.rarity).toBe('Rare')
    expect(i.baseType).toBe('Lazuli Ring')
    expect(i.mods).toHaveLength(5)
    expect(i.mods[0]).toMatchObject({ id: 'explicit.stat_2144192055', text: '+13 to Evasion Rating', value: 13 })
    expect(ninjaValue(i, prices)).toBeUndefined()
    const q = similarQuery(i) as any
    expect(q.query.type).toBe('Lazuli Ring')
    expect(q.query.stats[0].type).toBe('count')
    expect(q.query.stats[0].value.min).toBe(4)
    expect(q.query.stats[0].filters[1]).toEqual({ id: 'explicit.stat_3299347043', value: { min: 23 } })
  })

  it('quita el marcado de la web en los mods', () => {
    expect(plainText('+5 to [Dexterity|Dexterity]')).toBe('+5 to Dexterity')
    expect(plainText('+13 to [Evasion] Rating')).toBe('+13 to Evasion Rating')
  })

  it('gemas sin tallar llevan el nivel en el nombre de poe.ninja', () => {
    const gem: EcoItem = { id: 'g', tab: 'a', name: '', typeLine: 'Uncut Skill Gem', baseType: 'Uncut Skill Gem', rarity: 'Currency', stack: 1, ilvl: 0, corrupted: false, mods: [], level: 19 }
    expect(ninjaKey(gem)).toBe('Uncut Skill Gem (Level 19)')
    expect(ninjaValue(gem, prices)).toBe(50)
  })

  it('únicos se buscan por nombre y base', () => {
    const u: EcoItem = { id: 'u', tab: 'a', name: 'Headhunter', typeLine: 'Heavy Belt', baseType: 'Heavy Belt', rarity: 'Unique', stack: 1, ilvl: 80, corrupted: false, mods: [] }
    const q = similarQuery(u) as any
    expect(q.query).toMatchObject({ name: 'Headhunter', type: 'Heavy Belt' })
    expect(q.query.filters.type_filters.filters.rarity.option).toBe('unique')
  })

  it('pasa precios a exaltadas y estima con los anuncios de otros', () => {
    expect(toExalted({ amount: 2, currency: 'divine' }, prices)).toBe(400)
    expect(toExalted({ amount: 3, currency: 'chaos' }, prices)).toBe(30)
    expect(toExalted({ amount: 3, currency: 'rara' }, prices)).toBeUndefined()
    const l = (acc: string, amount: number, currency = 'exalted') => ({ listing: { account: { name: acc }, price: { amount, currency } }, item: {} })
    const est = estimateFromListings([l('Me#0001', 1), l('a#1', 10), l('b#1', 12), l('c#1', 1, 'divine'), l('d#1', 14), l('e#1', 11)], 'me#0001', prices)
    expect(est).toEqual({ unit: 12, samples: 5 })
    expect(estimateFromListings([l('Me#0001', 1)], 'Me#0001', prices)).toBeUndefined()
  })

  it('suma por pestaña y cuenta los que no tienen precio', () => {
    const base = { name: '', typeLine: 'x', baseType: 'x', rarity: 'Currency' as const, ilvl: 0, corrupted: false, mods: [] }
    const s = summarise([
      { ...base, id: '1', tab: 'A', stack: 10, value: { unit: 2, source: 'ninja', at: 0 } },
      { ...base, id: '2', tab: 'B', stack: 1, value: { unit: 50, source: 'trade', at: 0 } },
      { ...base, id: '3', tab: 'A', stack: 1 },
    ])
    expect(s.total).toBe(70)
    expect(s.unpriced).toBe(1)
    expect(s.tabs.map((t) => [t.tab, t.total])).toEqual([
      ['B', 50],
      ['A', 20],
    ])
  })

  it('ganancia por hora con las instantáneas de las últimas 24 h', () => {
    const h = 3600_000
    const snap = (at: number, total: number) => ({ at, total, divine: 200, tabs: {} })
    expect(profitPerHour([snap(0, 100)])).toBeUndefined()
    expect(profitPerHour([snap(0, 100), snap(2 * h, 300)])).toBe(100)
    // La de hace 30 h queda fuera de la ventana.
    expect(profitPerHour([snap(0, 0), snap(30 * h, 1000), snap(32 * h, 1100)])).toBe(50)
  })

  it('cuenta y búsqueda por cuenta', () => {
    expect(normalizeAccount(' Exile-1234 ')).toBe('Exile#1234')
    expect(normalizeAccount('Exile%231234')).toBe('Exile#1234')
    expect(validAccount('Exile#1234')).toBe(true)
    expect(validAccount('Exile')).toBe(false)
    const q = accountQuery('a#1234', 'currency') as any
    expect(q.query.filters.trade_filters.filters.account.input).toBe('a#1234')
    expect(q.query.filters.type_filters.filters.category.option).toBe('currency')
    expect(fmtEx(1234)).toBe('1.2k')
    expect(fmtEx(0.5)).toBe('0.5')
    expect(fmtEx(3)).toBe('3')
  })

  it('deduce el tipo de pestaña por lo que tiene', () => {
    const cats = { 'Divine Orb': 'Currency', 'Chaos Orb': 'Currency', 'Greater Essence of Haste': 'Essences', 'Iron Rune': 'Runes', 'Omen of Light': 'Ritual' }
    const it = (typeLine: string, extra: Partial<EcoItem> = {}): EcoItem =>
      ({ id: typeLine, tab: 't', name: '', typeLine, baseType: typeLine, rarity: 'Currency', stack: 1, ilvl: 0, corrupted: false, mods: [], ...extra }) as EcoItem
    expect(tabKind([it('Divine Orb'), it('Chaos Orb')], cats)).toBe('currency')
    expect(tabKind([it('Greater Essence of Haste')], cats)).toBe('essence')
    expect(tabKind([it('Iron Rune')], cats)).toBe('socketable')
    expect(tabKind([it('Omen of Light')], cats)).toBe('ritual')
    expect(tabKind([it('Waystone (Tier 15)', { tier: 15, rarity: 'Normal' })], cats)).toBe('map')
    // Mezcla: prémium, o cuádruple si hay algo más allá de la casilla 12.
    const rare = it('Sapphire Ring', { rarity: 'Rare', x: 3, y: 4 })
    expect(tabKind([it('Divine Orb'), rare], cats)).toBe('premium')
    expect(tabKind([rare, it('Gold Ring', { rarity: 'Rare', x: 18, y: 2 })], cats)).toBe('quad')
  })
})
