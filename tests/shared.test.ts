import { describe, expect, it } from 'vitest'
import { parseItem, toTemplate } from '../src/shared/itemParser'
import { buildStatIndex, buildTradeQuery, draftStatFilters, findStatId, summariseExchange } from './helpers'
import { parseLogLine } from '../src/shared/clientLog'
import { atLeast, buildRegex } from '../src/shared/regex'

const RARE_RING = `Item Class: Rings
Rarity: Rare
Gloom Loop
Sapphire Ring
--------
Requires: Level 40
--------
Item Level: 75
--------
+20% to Cold Resistance (implicit)
--------
+35 to maximum Life
+12% to Fire Resistance
Adds 3 to 7 Physical Damage to Attacks
--------
Corrupted`

const ADVANCED_ARMOUR = `Item Class: Body Armours
Rarity: Rare
Doom Shell
Advanced Plate Armour
--------
Quality: +20% (augmented)
Armour: 512 (augmented)
--------
Requires: Level 65, 120 Str
--------
Sockets: S S
--------
Item Level: 80
--------
+15% to Fire Resistance (rune)
--------
{ Prefix Modifier "Virile" (Tier: 2) — Life }
+120(110-124) to maximum Life
{ Suffix Modifier "of the Kiln" (Tier: 4) — Elemental, Fire, Resistance }
+30(26-30)% to Fire Resistance`

const CURRENCY = `Item Class: Stackable Currency
Rarity: Currency
Exalted Orb
--------
Stack Size: 3/20
--------
Augments a magic or rare item with a new random modifier
--------
Right click this item then left click a magic or rare item to apply it.`

const UNIQUE = `Item Class: Gloves
Rarity: Unique
Painter's Servant
Ornate Gauntlets
--------
Item Level: 60
--------
+50 to maximum Life
Adds 5 to 10 Fire Damage to Attacks
--------
The colours bleed together`

describe('itemParser', () => {
  it('parsea un anillo raro', () => {
    const it = parseItem(RARE_RING)
    expect(it.itemClass).toBe('Rings')
    expect(it.rarity).toBe('Rare')
    expect(it.name).toBe('Gloom Loop')
    expect(it.baseType).toBe('Sapphire Ring')
    expect(it.itemLevel).toBe(75)
    expect(it.corrupted).toBe(true)
    expect(it.mods.map((m) => [m.template, m.source])).toEqual([
      ['+#% to Cold Resistance', 'implicit'],
      ['+# to maximum Life', 'explicit'],
      ['+#% to Fire Resistance', 'explicit'],
      ['Adds # to # Physical Damage to Attacks', 'explicit'],
    ])
    expect(it.mods[3].values).toEqual([3, 7])
  })

  it('parsea Ctrl+Alt+C con rangos, tiers y runas', () => {
    const it = parseItem(ADVANCED_ARMOUR)
    expect(it.quality).toBe(20)
    expect(it.properties.Armour).toBe(512)
    expect(it.sockets).toBe(2)
    expect(it.mods).toHaveLength(3)
    expect(it.mods[0]).toMatchObject({ source: 'rune', template: '+#% to Fire Resistance' })
    expect(it.mods[1]).toMatchObject({ text: '+120 to maximum Life', values: [120], affix: 'prefix', tier: 2 })
    expect(it.mods[2]).toMatchObject({ text: '+30% to Fire Resistance', affix: 'suffix', tier: 4 })
  })

  it('parsea moneda sin tomar el texto descriptivo como mods', () => {
    const it = parseItem(CURRENCY)
    expect(it.rarity).toBe('Currency')
    expect(it.name).toBe('Exalted Orb')
    expect(it.stackSize).toBe(3)
    expect(it.mods).toHaveLength(0)
  })

  it('ignora el texto de ambientación de los únicos', () => {
    const it = parseItem(UNIQUE)
    expect(it.name).toBe("Painter's Servant")
    expect(it.mods.map((m) => m.text)).toEqual(['+50 to maximum Life', 'Adds 5 to 10 Fire Damage to Attacks'])
  })

  it('rechaza texto que no es un objeto', () => {
    expect(() => parseItem('hola')).toThrow()
  })

  it('toTemplate normaliza signos', () => {
    expect(toTemplate('-10% to Chaos Resistance').template).toBe('+#% to Chaos Resistance')
  })
})

describe('trade', () => {
  const index = buildStatIndex([
    {
      id: 'explicit',
      label: 'Explicit',
      entries: [
        { id: 'explicit.life', text: '+# to maximum Life', type: 'explicit' },
        { id: 'explicit.fire', text: '+#% to Fire Resistance', type: 'explicit' },
        { id: 'explicit.phys_local', text: 'Adds # to # Physical Damage (Local)', type: 'explicit' },
        { id: 'explicit.phys_attacks', text: 'Adds # to # Physical Damage to Attacks', type: 'explicit' },
      ],
    },
    { id: 'implicit', label: 'Implicit', entries: [{ id: 'implicit.cold', text: '+#% to Cold Resistance', type: 'implicit' }] },
  ])

  it('encuentra stats y genera la consulta', () => {
    const item = parseItem(RARE_RING)
    const filters = draftStatFilters(item, index)
    // Primero los pseudos (resistencias y vida sumadas), luego cada mod.
    expect(filters.map((f) => f.stat?.id)).toEqual([
      'pseudo.pseudo_total_resistance',
      'pseudo.pseudo_total_life',
      'implicit.cold',
      'explicit.life',
      'explicit.fire',
      'explicit.phys_attacks',
    ])
    expect(filters[0]).toMatchObject({ value: 32, min: 28, enabled: true }) // 20 frío (implícito) + 12 fuego
    expect(filters[1].min).toBe(31) // 90 % de 35
    expect(filters[2].enabled).toBe(false) // implícito: va dentro del pseudo
    expect(filters[3].foldedInto).toBe('Vida en total')

    const q: any = buildTradeQuery(item, filters, { status: 'securable', useBaseType: true })
    expect(q.query.status.option).toBe('securable')
    expect(q.query.type).toBe('Sapphire Ring')
    expect(q.query.stats[0].filters.map((f: any) => f.id)).toEqual(['pseudo.pseudo_total_resistance', 'pseudo.pseudo_total_life', 'explicit.phys_attacks'])
    expect(q.sort).toEqual({ price: 'asc' })
  })

  it('usa nombre y base para únicos', () => {
    const q: any = buildTradeQuery(parseItem(UNIQUE), [], { status: 'securable', useBaseType: true })
    expect(q.query.name).toBe("Painter's Servant")
    expect(q.query.type).toBe('Ornate Gauntlets')
  })

  it('encuentra ids de moneda', () => {
    expect(findStatId([{ id: 'Currency', label: null, entries: [{ id: 'exalted', text: 'Exalted Orb' }] }], 'exalted orb')).toBe('exalted')
  })

  it('ordena ofertas del intercambio por ratio', () => {
    const offers = summariseExchange({
      a: { listing: { account: { name: 'A' }, offers: [{ exchange: { amount: 10 }, item: { amount: 1, stock: 5 } }] } },
      b: { listing: { account: { name: 'B' }, offers: [{ exchange: { amount: 9 }, item: { amount: 2, stock: 8 } }] } },
    })
    expect(offers.map((o) => o.ratio)).toEqual([4.5, 10])
  })
})

describe('clientLog', () => {
  it('detecta cambios de zona y niveles', () => {
    expect(parseLogLine('2025/01/10 18:00:00 123 abc [INFO Client 42] : You have entered Clearfell.')).toEqual({
      type: 'zone',
      zone: 'Clearfell',
      time: '2025/01/10 18:00:00',
    })
    expect(parseLogLine('2025/01/10 18:00:00 123 abc [DEBUG Client 42] [SCENE] Set Source [The Grelwood]')).toMatchObject({
      zone: 'The Grelwood',
    })
    expect(parseLogLine('2025/01/10 18:00:00 123 abc [DEBUG Client 42] [SCENE] Set Source [(null)]')).toBeNull()
    expect(parseLogLine('2025/01/10 18:00:00 123 abc [INFO Client 42] : Aaron (Mercenary) is now level 12')).toMatchObject({
      type: 'level',
      level: 12,
      characterClass: 'Mercenary',
    })
  })
})

describe('regex', () => {
  const matchesAtLeast = (n: number, v: number) => new RegExp(`^${atLeast(n)}$`).test(String(v))
  it('atLeast casa exactamente con los números >= n', () => {
    for (const n of [0, 5, 9, 10, 65, 99, 100, 150, 999]) {
      for (let v = 0; v <= 1200; v++) expect(matchesAtLeast(n, v), `n=${n} v=${v}`).toBe(v >= n)
    }
  })
  it('compone include / exclude / numéricos', () => {
    expect(buildRegex({ include: ['rarity'], exclude: ['reflect', 'regen'], numeric: [{ label: 'Quantity: \\+', min: 60 }] })).toBe(
      `"!reflect|regen" "rarity" "Quantity: \\+([7-9]\\d|6[0-9]|[1-9]\\d{2,})"`,
    )
  })
})

describe('ajustes por juego', () => {
  it('guarda y recupera los ajustes de cada juego al cambiar', async () => {
    const { DEFAULT_SETTINGS, switchGame } = await import('../src/shared/settings')
    const start = { ...DEFAULT_SETTINGS, league: 'Runes of Aldur', regexPresets: [{ id: 'a', name: 'PoE2', regex: 'x' }] }
    const first = switchGame(start, 'poe2')
    expect(first.game).toBe('poe2')
    expect(first.league).toBe('Runes of Aldur')
    const p1 = switchGame(first, 'poe1')
    expect(p1.windowTitle).toBe('Path of Exile')
    expect(p1.league).toBe('')
    expect(p1.regexPresets).toEqual([])
    const back = switchGame({ ...p1, league: 'Settlers' }, 'poe2')
    expect(back.league).toBe('Runes of Aldur')
    expect(back.windowTitle).toBe('Path of Exile 2')
    expect(back.byGame.poe1?.league).toBe('Settlers')
  })
})
