import { describe, expect, it } from 'vitest'
import { parseItem } from '../src/shared/itemParser'
import {
  buildItemIndex, buildStatIndex, buildTradeQuery, completeItem, defaultMisc, defaultRarity, draftStatFilters, possibleUniques, resolveBase,
} from '../src/shared/trade'
import { countSuspects, draftPropFilters, itemProps, listingAsItem, priceListings, suggestedPrice } from '../src/shared/priceCheck'
import { autoSearch, relax, tickVariableMods } from '../src/shared/priceSearch'
import { catalystRows, runeRows } from '../src/shared/augments'

const items = buildItemIndex([
  {
    id: 'x',
    entries: [
      { type: 'Overseer Tablet' }, { type: 'Ritual Tablet' }, { type: 'Mana Flask' }, { type: 'Ultimate Mana Flask' }, { type: 'Lamellar Mail' }, { type: 'Waxed Jacket' },
      { type: 'Waxed Jacket', name: 'Gloomform', flags: { unique: true } },
    ],
  },
])
const e = (id: string, text: string, type = 'explicit') => ({ id, text, type })
const stats = buildStatIndex([
  {
    id: 'explicit', label: 'Explicit',
    entries: [
      e('explicit.stat_1867001943|7', 'Grants Lesser Vitae Affinity'), e('explicit.stat_3850797892|41', 'Grants Moderate Enhancement Affinity'),
      e('explicit.stat_2541588780|15', 'Grants Greater Assault Affinity'), e('explicit.stat_1', 'Map has #% increased Magic Monsters'),
      e('explicit.stat_2', '#% increased Lightning Damage'), e('explicit.stat_3', '+# to Accuracy Rating'), e('explicit.stat_4', '#% increased Movement Speed'),
    ],
  },
])
const full = (t: string) => completeItem(parseItem(t), items, stats)
const query = (t: string) => {
  const it = full(t)
  return (buildTradeQuery(it, draftStatFilters(it, stats), { status: 'securable', useBaseType: true, misc: defaultMisc(it), props: draftPropFilters(it) }) as any).query
}

const JEWEL = `Item Class: Jewels
Rarity: Unique
Pale Sovereign's Demand
Diamond
--------
Limited to: 1
--------
Item Level: 80
--------
Grants Lesser Vitae Affinity
Grants Moderate Enhancement Affinity
Grants Greater Assault Affinity
--------
A crown is only as heavy as the head beneath it.`

const listing = (acc: string, amount: number, mods: string[] = []) => ({
  id: `${acc}${amount}`,
  listing: { account: { name: acc }, price: { amount, currency: 'exalted' }, indexed: '' },
  item: { typeLine: 'X', explicitMods: mods.map((d) => ({ description: d })) },
})

describe('qué se busca', () => {
  it('únicos con mods que varían: afinidades marcadas, texto descriptivo fuera', () => {
    const it = full(JEWEL)
    expect(it.mods.map((m) => m.text)).toEqual(['Grants Lesser Vitae Affinity', 'Grants Moderate Enhancement Affinity', 'Grants Greater Assault Affinity'])
    const q = query(JEWEL)
    expect(q.name).toBe("Pale Sovereign's Demand")
    expect(q.stats[0].filters.map((f: any) => f.id)).toEqual(['explicit.stat_1867001943|7', 'explicit.stat_3850797892|41', 'explicit.stat_2541588780|15'])
    expect(q.filters.misc_filters.filters.identified).toEqual({ option: 'true' })
  })

  it('Ctrl+Alt+C: quita "(...)" y "— Unscalable Value" de los mods', () => {
    const t = `Item Class: Jewels
Rarity: Unique
Pale Sovereign's Demand
Diamond
--------
Limited to: 1
--------
Item Level: 82
--------
{ Unique Modifier }
Grants Lesser Vitae Affinity(...) — Unscalable Value
{ Unique Modifier }
Grants Moderate Enhancement Affinity(Moderate Assault Affinity-Moderate Vitae Affinity) — Unscalable Value
{ Unique Modifier — Lightning }
25(20-30)% increased Lightning Damage — Unscalable Value
--------
A crown is only as heavy as the head beneath it.`
    expect(full(t).mods.map((m) => m.text)).toEqual(['Grants Lesser Vitae Affinity', 'Grants Moderate Enhancement Affinity', '25% increased Lightning Damage'])
    expect(full(t).mods[2].ranges).toEqual([[20, 30]])
    expect(query(t).stats[0].filters.map((f: any) => f.id)).toEqual(['explicit.stat_1867001943|7', 'explicit.stat_3850797892|41'])
    expect(parseItem(t.replace('Affinity(...)', 'Flask(s)')).mods[0].text).toBe('Grants Lesser Vitae Flask(s)')
  })

  it('mágicos: base sacada del nombre y rareza mágica', () => {
    expect(resolveBase('Opaque Ultimate Mana Flask of the Copious', items)).toBe('Ultimate Mana Flask')
    const q = query(`Item Class: Tablet
Rarity: Magic
Teeming Overseer Tablet
--------
Item Level: 80
--------
Empowers the Map Boss of a Map (implicit)
9 uses remaining (implicit)
--------
Map has 38% increased Magic Monsters`)
    expect(q.type).toBe('Overseer Tablet')
    expect(q.filters.type_filters.filters.rarity).toEqual({ option: 'magic' })
    expect(q.stats[0].filters).toContainEqual({ id: 'pseudo.pseudo_number_of_uses_remaining', value: { min: 9 }, disabled: false })
  })

  it('tablillas: mods en singular en trade e implícito de dos líneas', () => {
    const index = buildStatIndex([{ id: 'x', label: 'x', entries: [
      { id: 'explicit.stat_2323782229', type: 'explicit', text: 'Slaying Rare Monsters in Area pauses the Delirium Mirror Timer for 1 second' },
      { id: 'explicit.stat_2323782229', type: 'explicit', text: 'Slaying Rare Monsters in Map pauses the Delirium Mirror Timer for 1 second' },
      { id: 'explicit.stat_395808938', type: 'explicit', text: 'Map contains an additional Essence' },
      { id: 'explicit.stat_1', type: 'explicit', text: 'Map contains an additional Shrine' },
      { id: 'explicit.stat_2', type: 'explicit', text: 'Map contains an additional Shrine' },
      { id: 'implicit.stat_3879011313', type: 'implicit', text: 'Adds a Mirror of Delirium to a Map \n# use remaining' },
    ] }] as any)
    for (const head of ['', '{ Implicit Modifier }\n']) for (const tail of ['', ' (implicit)']) {
      if (!head && !tail) continue
      const it = parseItem(`Item Class: Tablet
Rarity: Magic
Delirium Tablet of Freeze Time
--------
Item Level: 80
--------
${head}Adds a Mirror of Delirium to a Map
10 uses remaining${tail}
--------
{ Suffix Modifier "of Freeze Time" (Tier: 1) }
Slaying Rare Monsters in Map pauses the Delirium Mirror Timer for 5(3-5) seconds
Map contains 2 additional Essences
Map contains 2 additional Shrines`)
      const rows = draftStatFilters(it, index).filter((f) => f.mod)
      const row = (t: string) => rows.find((f) => f.label.includes(t))!
      expect(row('Adds a Mirror')).toMatchObject({ stat: { id: 'implicit.stat_3879011313' }, enabled: false })
      expect(row('pauses')).toMatchObject({ stat: { id: 'explicit.stat_2323782229' }, enabled: true, min: 4 })
      expect(row('Essences').stat?.id).toBe('explicit.stat_395808938')
      // Dos stats con el mismo texto: no se adivina.
      expect(row('Shrines').stat).toBeUndefined()
    }
  })

  it('base normal: rareza normal, nivel hasta 82 y sin defensas', () => {
    const base = `Item Class: Body Armours
Rarity: Normal
Exceptional Lamellar Mail
--------
Armour: 230
Evasion Rating: 208
--------
Item Level: 84`
    const q = query(base)
    expect(q.type).toBe('Lamellar Mail')
    expect(q.filters.type_filters.filters).toEqual({ rarity: { option: 'normal' }, ilvl: { min: 82 } })
    expect(q.filters.equipment_filters).toBeUndefined()
    // La rareza se puede cambiar, y en PoE1 el nivel va en otro grupo.
    const it = full(base)
    const any: any = buildTradeQuery(it, [], { status: 'any', useBaseType: true, rarity: 'any', game: 'poe1', props: draftPropFilters(it) })
    expect(any.query.filters.type_filters).toBeUndefined()
    expect(any.query.filters.misc_filters.filters).toEqual({ ilvl: { min: 82 } })
    expect(defaultRarity(full(JEWEL))).toBe('unique')
  })

  it('único sin identificar: solo sin identificar, con los que puede ser', () => {
    const t = `Item Class: Body Armours
Rarity: Unique
Waxed Jacket
--------
Evasion Rating: 53
Energy Shield: 25
--------
Item Level: 80
--------
Unidentified`
    const q = query(t)
    expect(q.name).toBeUndefined()
    expect(q.type).toBe('Waxed Jacket')
    expect(q.filters.misc_filters.filters.identified).toEqual({ option: 'false' })
    expect(possibleUniques(full(t), items)).toEqual(['Gloomform'])
  })

  it('waystones: por rareza y grupos, no por sus mods de peligro', () => {
    const q = query(`Item Class: Waystones
Rarity: Rare
Cruel Progression
Waystone (Tier 14)
--------
Item Rarity: +15% (augmented)
Pack Size: +23% (augmented)
Monster Rarity: +41% (augmented)
Waystone Drop Chance: +95% (augmented)
--------
Item Level: 78
--------
22% more Monster Life`)
    expect(q.filters.map_filters.filters).toEqual({ map_iir: { min: 13 }, map_packsize: { min: 20 }, map_rare_monsters: { min: 36 }, map_tier: { min: 14, max: 14 } })
    expect(q.stats[0].filters).toEqual([])
  })

  it('la calidad multiplica aparte de los increased (valores reales de trade)', () => {
    const it = parseItem(`Item Class: Body Armours
Rarity: Rare
Doom Shell
Conqueror Plate
--------
Armour: 853 (augmented)
--------
72% increased Armour`)
    expect(itemProps(it).ar).toBe(1024)
  })
})

describe('precio fiable', () => {
  it('aparta los que están muy por debajo del resto', () => {
    expect(countSuspects([2, 25, 28, 30, 35, 45])).toBe(1)
    expect(countSuspects([15, 15, 100, 100, 120, 130, 150])).toBe(2)
    expect(countSuspects([10, 11, 12, 13, 14, 15])).toBe(0)
    expect(countSuspects([2, 16, 20, 24])).toBe(0) // pocos: no se puede saber
  })
  it('cuenta cada vendedor una vez y da venta rápida y confianza', () => {
    const list = priceListings([listing('a', 1), listing('a', 20), ...['b', 'c', 'd', 'f', 'g'].map((n, i) => listing(n, 20 + i))], '', { 'Exalted Orb': 1 })
    expect(list.filter((l) => l.suspect).map((l) => l.account)).toEqual(['a'])
    expect(suggestedPrice(list)).toEqual({ ex: 22, fast: 20, samples: 5, suspects: 1, confidence: 'high' })
    expect(suggestedPrice(list, 1)!.confidence).toBe('medium')
    expect(suggestedPrice(list, 2)!.confidence).toBe('low')
  })
})

describe('aflojar y mods que varían', () => {
  const RARE = `Item Class: Boots
Rarity: Rare
Doom Track
Iron Boots
--------
Item Level: 80
--------
{ Suffix Modifier "of X" (Tier: 6) }
+50 to Accuracy Rating
{ Prefix Modifier "Y" (Tier: 1) }
35% increased Movement Speed
{ Suffix Modifier "Z" (Tier: 4) }
20% increased Lightning Damage`

  it('quita primero lo menos importante y deja siempre algo', () => {
    const it = full(RARE)
    const f = draftStatFilters(it, stats)
    expect(relax(it, f, [], 1)).toEqual(['+50 to Accuracy Rating'])
    expect(relax(it, f, [], 5)).toEqual(['20% increased Lightning Damage'])
    expect(f.filter((x) => x.enabled).map((x) => x.label)).toEqual(['35% increased Movement Speed'])
  })

  it('repite la búsqueda hasta tener bastantes', async () => {
    const it = full(RARE)
    const filters = draftStatFilters(it, stats)
    const r = await autoSearch({
      item: it, filters, props: [], parse: listingAsItem,
      search: async () => { const n = filters.filter((f) => f.enabled).length; return { id: `q${n}`, total: n === 3 ? 2 : 40, result: [] } },
      fetch: async () => [],
    })
    expect(r.res.id).toBe('q2')
    expect(r.dropped).toEqual(['+50 to Accuracy Rating'])
  })

  it('marca los mods que no traen todas las copias del único', () => {
    const f = draftStatFilters(full(RARE.replace('Rarity: Rare', 'Rarity: Unique')), stats)
    const copy = (...m: string[]) => listingAsItem({ explicitMods: m })
    const ls = [copy('+10 to Accuracy Rating', '30% increased Movement Speed'), copy('+20 to Accuracy Rating'), copy('+20 to Accuracy Rating'), copy('+30 to Accuracy Rating')]
    expect(tickVariableMods(f, ls)).toEqual(['35% increased Movement Speed', '20% increased Lightning Damage'])
    expect(tickVariableMods(f, ls.slice(0, 2))).toEqual([])
  })
})

describe('runas y catalizadores', () => {
  it('runa en un arma: DPS antes y después', () => {
    const it = parseItem(`Item Class: Bows
Rarity: Rare
A
Gemini Bow
--------
Quality: +20% (augmented)
Physical Damage: 100-100 (augmented)
Attacks per Second: 1.00
--------
Sockets: S S
--------
100% increased Physical Damage`)
    const rows = runeRows(it, [
      { name: 'Iron Rune', kind: 'Rune', types: { weapon: ['20% increased Physical Damage'], armour: ['x'] } },
      { name: 'Desert Rune', kind: 'Rune', types: { weapon: ['Adds 7 to 11 Fire Damage'] } },
      { name: 'Legado', kind: 'Rune', types: { bow: ['50% increased Attack Speed', '20% less Attack Damage', 'Bonded: x'] } },
      { name: 'Solo casco', kind: 'SoulCore', types: { helmet: ['x'] } },
    ], { 'Iron Rune': 2 })
    expect(rows).toEqual([
      { name: 'Iron Rune', lines: ['20% increased Physical Damage'], effect: { label: 'DPS', from: 100, to: 110 }, ex: 2 },
      { name: 'Desert Rune', lines: ['Adds 7 to 11 Fire Damage'], effect: { label: 'DPS', from: 100, to: 109 }, ex: undefined },
      // Con un "less" no se da un DPS que engañe, y las líneas Bonded no salen.
      { name: 'Legado', lines: ['50% increased Attack Speed', '20% less Attack Damage'], effect: undefined, ex: undefined },
    ])
  })
  it('catalizador: solo los mods de su tipo', () => {
    const it = parseItem(`Item Class: Rings
Rarity: Rare
A
Ruby Ring
--------
{ Suffix Modifier "of the Volcano" (Tier: 2) — Elemental, Fire, Resistance }
+40(36-40)% to Fire Resistance
{ Prefix Modifier "Vigorous" (Tier: 5) — Life }
+60(55-64) to maximum Life`)
    expect(catalystRows(it, {}).map((r) => [r.name, r.lines])).toEqual([
      ['Flesh Catalyst', ['+60→72 to maximum Life']],
      ["Xoph's Catalyst", ['+40→48% to Fire Resistance']],
    ])
  })
})
