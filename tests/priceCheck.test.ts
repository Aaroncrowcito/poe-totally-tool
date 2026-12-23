import { describe, expect, it } from 'vitest'
import { parseItem } from '../src/shared/itemParser'
import { applyPreset, buildStatIndex, buildTradeQuery, defaultMisc, draftStatFilters } from '../src/shared/trade'
import { compareWith, draftPropFilters, itemProps, listingAsItem, priceListings, pseudos, suggestedPrice } from '../src/shared/priceCheck'

const RES_RING = `Item Class: Rings
Rarity: Rare
Storm Band
Ruby Ring
--------
Item Level: 81
--------
+25% to Fire Resistance (implicit)
--------
{ Suffix Modifier "of the Volcano" (Tier: 2) — Elemental, Fire, Resistance }
+40(36-40)% to Fire Resistance
{ Suffix Modifier "of the Squall" (Tier: 4) — Elemental, Lightning, Resistance }
+28(26-30)% to Lightning Resistance
{ Suffix Modifier "of the Prism" (Tier: 3) — Elemental, Resistance }
+8(6-9)% to all Elemental Resistances
{ Suffix Modifier (Tier: 2) — Chaos, Resistance }
+16(13-17)% to Lightning and Chaos Resistances (desecrated)
{ Prefix Modifier "Vigorous" (Tier: 5) — Life }
+60(55-64) to maximum Life
{ Prefix Modifier (Tier: 6) — Attribute }
+12(9-15) to Strength and Dexterity`

const BOW = `Item Class: Bows
Rarity: Rare
Grim Song
Gemini Bow
--------
Quality: +10% (augmented)
Physical Damage: 40-80 (augmented)
Lightning Damage: 5-55 (augmented)
Critical Hit Chance: 5.00%
Attacks per Second: 1.20
--------
Sockets: S S
--------
Item Level: 79
--------
{ Prefix Modifier "Tyrannical" (Tier: 2) — Damage, Physical, Attack }
100(90-104)% increased Physical Damage
{ Prefix Modifier (Tier: 3) — Damage, Elemental, Lightning, Attack }
Adds 5(3-6) to 55(50-60) Lightning Damage
{ Suffix Modifier (Tier: 4) — Attack, Speed }
10(8-10)% increased Attack Speed
{ Suffix Modifier (Tier: 3) — Critical }
+1.2(1-1.5)% to Critical Hit Chance`

const ARMOUR = `Item Class: Body Armours
Rarity: Rare
Doom Shell
Advanced Plate Armour
--------
Quality: +0%
Armour: 600 (augmented)
--------
Item Level: 80
--------
{ Prefix Modifier (Tier: 2) — Defences, Armour }
50(42-50)% increased Armour
{ Prefix Modifier (Tier: 2) — Life }
+120(110-124) to maximum Life`

describe('price check por valor', () => {
  it('suma las resistencias en un pseudo (todas ×3, dobles ×2)', () => {
    const item = parseItem(RES_RING)
    const res = pseudos(item.mods).find((p) => p.id === 'pseudo.pseudo_total_resistance')!
    // 25 + 40 + 28 + 8×3 + 16×2 = 149
    expect(res.total).toBe(149)
    expect(pseudos(item.mods).map((p) => p.id)).toEqual([
      'pseudo.pseudo_total_resistance',
      'pseudo.pseudo_total_chaos_resistance',
      'pseudo.pseudo_total_life',
      'pseudo.pseudo_total_strength',
      'pseudo.pseudo_total_dexterity',
    ])
  })

  it('pseudos con mínimo del tier y caos sin mínimo', () => {
    // Un único con los mismos mods: se busca por nombre, sin mods marcados.
    const unique = draftStatFilters(parseItem(RES_RING.replace('Rarity: Rare', 'Rarity: Unique')), null)
    expect(unique.length).toBeGreaterThan(0)
    expect(unique.some((x) => x.enabled)).toBe(false)
    const f = draftStatFilters(parseItem(RES_RING), null)
    const res = f.find((x) => x.stat?.id === 'pseudo.pseudo_total_resistance')!
    expect(res.min).toBe(134) // 90 % de 149
    // El implícito no tiene rango: sin mínimo del tier para el total.
    expect(res.tierMin).toBeUndefined()
    const chaos = f.find((x) => x.stat?.id === 'pseudo.pseudo_total_chaos_resistance')!
    expect(chaos).toMatchObject({ noMin: true, min: undefined, enabled: true })
    const life = f.find((x) => x.stat?.id === 'pseudo.pseudo_total_life')!
    applyPreset(life, 'tier')
    expect(life.min).toBe(55)
    applyPreset(life, 'exact')
    expect(life.min).toBe(60)
    // Las líneas sueltas quedan plegadas y apagadas.
    expect(f.filter((x) => !x.pseudo).every((x) => !x.enabled && x.foldedInto)).toBe(true)
  })

  it('runas (augment en trade), rangos de un número y "reduced" como "increased" en negativo', () => {
    const it = parseItem(`Item Class: Bows
Rarity: Rare
Corruption Mark
Twin Bow
--------
Item Level: 57
--------
Adds 2 to 40 Lightning Damage (rune)
--------
+50(50)% Surpassing chance to fire an additional Arrow (implicit)
--------
{ Suffix Modifier (Tier: 3) }
25(20-30)% reduced Attribute Requirements`)
    expect(it.mods.map((m) => m.text)).toEqual([
      'Adds 2 to 40 Lightning Damage',
      '+50% Surpassing chance to fire an additional Arrow',
      '25% reduced Attribute Requirements',
    ])
    expect(it.mods[1].ranges).toEqual([[50, 50]])
    const index = buildStatIndex([
      { id: 'rune', label: 'Augment', entries: [{ id: 'rune.stat_3336890334', text: 'Adds # to # Lightning Damage', type: 'augment' }] },
      { id: 'implicit', label: 'Implicit', entries: [{ id: 'implicit.stat_2463230181', text: '#% Surpassing chance to fire an additional Arrow', type: 'implicit' }] },
      { id: 'explicit', label: 'Explicit', entries: [{ id: 'explicit.stat_3639275092', text: '#% increased Attribute Requirements', type: 'explicit' }] },
    ])
    const f = draftStatFilters(it, index)
    expect(f.map((x) => x.stat?.id)).toEqual(['rune.stat_3336890334', 'implicit.stat_2463230181', 'explicit.stat_3639275092'])
    const req = f[2]
    expect(req).toMatchObject({ invert: true, min: undefined, max: -22, enabled: true })
    applyPreset(req, 'tier')
    expect(req.max).toBe(-20)
    const q: any = buildTradeQuery(it, f, { status: 'securable', useBaseType: true })
    expect(q.query.stats[0].filters).toContainEqual({ id: 'explicit.stat_3639275092', value: { max: -20 }, disabled: false })
  })

  it('rangos de tier de Ctrl+Alt+C', () => {
    const it = parseItem(BOW)
    expect(it.mods[1].ranges).toEqual([[3, 6], [50, 60]])
    expect(it.mods[3].ranges).toEqual([[1, 1.5]])
  })

  it('arma: DPS al 20 % de calidad y líneas locales plegadas', () => {
    const it = parseItem(BOW)
    expect(it.aps).toBe(1.2)
    expect(it.damage).toEqual({ physical: [40, 80], elemental: [[5, 55]] })
    const p = itemProps(it)
    // La calidad multiplica aparte: físico 60 × 1,2/1,1 × 1.2 = 78.5 ; elemental 30 × 1.2 = 36
    expect(p.pdps).toBe(78.5)
    expect(p.edps).toBe(36)
    expect(p.dps).toBe(114.5)
    const props = draftPropFilters(it)
    expect(props.find((x) => x.key === 'dps')).toMatchObject({ enabled: true, min: 103 })
    expect(props.find((x) => x.key === 'rune_sockets')).toMatchObject({ enabled: true, min: 2 })
    const f = draftStatFilters(it, null)
    expect(f.filter((x) => x.foldedInto === 'DPS').map((x) => x.label)).toEqual([
      '100% increased Physical Damage',
      'Adds 5 to 55 Lightning Damage',
      '10% increased Attack Speed',
    ])
    const q: any = buildTradeQuery(it, f, { status: 'securable', useBaseType: true, props })
    expect(q.query.filters.equipment_filters.filters).toEqual({ dps: { min: 103 }, rune_sockets: { min: 2 } })
  })

  it('armadura: defensa al 20 % de calidad', () => {
    const it = parseItem(ARMOUR)
    // 600 × 1,2 = 720 (comprobado con anuncios reales: 853 -> 1024)
    expect(itemProps(it).ar).toBe(720)
    const f = draftStatFilters(it, null)
    expect(f.find((x) => x.label === '50% increased Armour')?.foldedInto).toBe('Defensas')
  })

  it('corrupto y espejado como tu objeto; el resto da igual', () => {
    const m = defaultMisc(parseItem(RES_RING))
    expect(m.corrupted).toBe('false')
    expect(m.fractured_item).toBe('any')
    const q: any = buildTradeQuery(parseItem(RES_RING), [], { status: 'any', useBaseType: true, misc: m })
    expect(q.query.filters.misc_filters.filters).toEqual({ corrupted: { option: 'false' }, mirrored: { option: 'false' } })
  })

  it('compara un anuncio con tu objeto y sugiere precio sin tus anuncios', () => {
    const listing = (acc: string, amount: number, mods: string[], ext: any = {}) => ({
      id: acc,
      listing: { account: { name: acc }, price: { amount, currency: 'exalted' }, indexed: '' },
      item: { name: 'X', typeLine: 'Ruby Ring', explicitMods: mods.map((d) => ({ description: d })), extended: ext },
    })
    const theirs = listingAsItem(listing('a', 1, ['+30% to [Fire|Fire] Resistance', '+10% to all Elemental Resistances', '+70 to maximum Life']).item)
    const rows = compareWith(theirs, [
      { label: 'Resistencias', mine: 149, pseudoId: 'pseudo.pseudo_total_resistance' },
      { label: 'Vida', mine: 60, template: '+# to maximum Life' },
      { label: 'Maná', mine: 40, template: '+# to maximum Mana' },
    ])
    expect(rows.map((r) => r.diff)).toEqual([89, -10, undefined])

    const list = priceListings(
      [listing('Me#1', 1, []), listing('a', 10, []), listing('b', 30, []), listing('c', 20, []), listing('d', 5, [])],
      'me#1',
      { 'Exalted Orb': 1 },
    )
    expect(list[0]).toMatchObject({ own: true, used: false })
    expect(suggestedPrice(list)).toMatchObject({ ex: 10, fast: 5, samples: 4 }) // 5, 10, 20, 30 -> mediana baja 10
  })
})
