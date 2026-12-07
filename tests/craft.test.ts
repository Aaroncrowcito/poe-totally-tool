import { describe, expect, it } from 'vitest'
import { parseItem } from '../src/shared/itemParser'
import {
  CraftDb, CraftError, PLAN_VARIANTS, importItem, nextStep, simulatePlan, addChances, applyCurrency, applyEssence, chooseReveal, itemText, modText, newItem, rerollReveal,
  type CraftData, type CraftItem, type CraftMod, type OmenId,
} from '../src/shared/craft'

const mod = (id: string, t: 'P' | 'S', group: string, lvl: number, line: string, extra: Partial<CraftMod> = {}): CraftMod => ({
  id, t, group, lvl, lines: [line], wk: ['ring', 'default'], wv: [1, 0], tags: [], ...extra,
})

const data: CraftData = {
  mods: [
    mod('Life1', 'P', 'Life', 1, '+(10-19) to maximum Life'),
    mod('Life2', 'P', 'Life', 40, '+(40-49) to maximum Life'),
    mod('Life3', 'P', 'Life', 75, '+(80-89) to maximum Life'),
    mod('Mana1', 'P', 'Mana', 1, '+(10-19) to maximum Mana'),
    mod('Phys1', 'P', 'Phys', 10, 'Adds (1-2) to (3-4) Physical Damage to Attacks'),
    mod('Fire1', 'S', 'Fire', 1, '+(6-10)% to Fire Resistance'),
    mod('Fire2', 'S', 'Fire', 60, '+(26-30)% to Fire Resistance'),
    mod('Cold1', 'S', 'Cold', 1, '+(6-10)% to Cold Resistance'),
    mod('Light1', 'S', 'Light', 1, '+(6-10)% to Lightning Resistance'),
    mod('Str1', 'S', 'Str', 1, '+(5-8) to Strength'),
    mod('BootOnly', 'S', 'Speed', 1, '(10-15)% increased Movement Speed', { wk: ['boots', 'default'], wv: [1, 0] }),
    mod('DesP', 'P', 'DesLife', 1, '(5-8)% increased maximum Life', { des: true, tags: ['ulaman_mod'], wk: ['ring', 'default'], wv: [1, 0] }),
    mod('DesP2', 'P', 'DesMana', 1, '(5-8)% increased maximum Mana', { des: true, tags: ['amanamu_mod'] }),
    mod('DesS', 'S', 'DesRes', 1, '+(5-8)% to all Elemental Resistances', { des: true, tags: ['kurgal_mod'] }),
  ],
  bases: [{ name: 'Iron Ring', type: 'Ring', tags: ['ring', 'default'], implicit: 'Adds 1 to 4 Physical Damage to Attacks', lvl: 1 }],
  essences: [
    { id: 'EssLife', name: 'Essence of the Body', type: 'Life', lvl: 40, mods: { Ring: { id: 'EssLifeRing', t: 'P', group: 'Life', lines: ['+(50-60) to maximum Life'], lvl: 40 } } },
    { id: 'PerfLife', name: 'Perfect Essence of the Body', type: 'Life', lvl: 72, mods: { Ring: { id: 'PerfLifeRing', t: 'S', group: 'LifeRegen', lines: ['(20-30)% increased Life Regeneration rate'], lvl: 72 } } },
    { id: 'Empty', name: 'Essence of the Abyss', type: 'Abyss', lvl: 1, mods: [] },
  ],
}

const db = new CraftDb(data)
let seed = 1
const rng = () => {
  seed = (seed * 16807) % 2147483647
  return (seed - 1) / 2147483646
}
const none = new Set<OmenId>()
const apply = (it: CraftItem, cur: Parameters<typeof applyCurrency>[2], omens: OmenId[] = []) => applyCurrency(db, it, cur, new Set(omens), rng).item

describe('crafteo', () => {
  it('pool por etiquetas de la base y tiers', () => {
    const pool = db.pool('Iron Ring').map((m) => m.id)
    expect(pool).not.toContain('BootOnly')
    expect(pool).not.toContain('DesP')
    expect(db.tier('Iron Ring', { id: 'Life3', group: 'Life', t: 'P' })).toBe(1)
    expect(db.tier('Iron Ring', { id: 'Life1', group: 'Life', t: 'P' })).toBe(3)
  })

  it('transmutar, aumentar y regal respetan rareza y huecos', () => {
    let it = apply(newItem('Iron Ring', 82), 'transmute')
    expect(it.rarity).toBe('magic')
    expect(it.mods).toHaveLength(1)
    it = apply(it, 'augment')
    expect(it.mods).toHaveLength(2)
    expect(new Set(it.mods.map((m) => m.t)).size).toBe(2)
    expect(() => apply(it, 'augment')).toThrow(CraftError)
    it = apply(it, 'regal')
    expect(it.rarity).toBe('rare')
    expect(it.mods).toHaveLength(3)
  })

  it('nivel de objeto y nivel mínimo de los orbes perfectos', () => {
    for (let i = 0; i < 30; i++) {
      const it = apply(newItem('Iron Ring', 50), 'transmute')
      expect(it.mods[0].lvl).toBeLessThanOrEqual(50)
    }
    const perfect = apply(newItem('Iron Ring', 82), 'transmute3')
    expect(perfect.mods[0].id).toBe('Life3') // único mod de nivel >= 70
    expect(() => apply(newItem('Iron Ring', 60), 'transmute3')).toThrow(CraftError)
  })

  it('alquimia da 4 mods sin grupos repetidos y nunca más de 3 por lado', () => {
    for (let i = 0; i < 50; i++) {
      const it = apply(newItem('Iron Ring', 82), 'alchemy')
      expect(it.mods).toHaveLength(4)
      expect(new Set(it.mods.map((m) => m.group)).size).toBe(4)
      expect(it.mods.filter((m) => m.t === 'P').length).toBeLessThanOrEqual(3)
    }
  })

  it('omens de exaltar: lado forzado y dos mods', () => {
    const it = apply(newItem('Iron Ring', 82), 'transmute')
    const rare = { ...it, rarity: 'rare' as const, mods: [] }
    const r = applyCurrency(db, rare, 'exalt', new Set<OmenId>(['greaterExaltation', 'dextralExaltation']), rng)
    expect(r.item.mods).toHaveLength(2)
    expect(r.item.mods.every((m) => m.t === 'S')).toBe(true)
    expect(r.used.sort()).toEqual(['dextralExaltation', 'greaterExaltation'])
  })

  it('chaos con Whittling quita el de menor nivel', () => {
    const it: CraftItem = { ...newItem('Iron Ring', 82), rarity: 'rare', mods: [] }
    it.mods.push({ id: 'Life3', t: 'P', group: 'Life', lvl: 75, lines: ['x'], values: [] })
    it.mods.push({ id: 'Mana1', t: 'P', group: 'Mana', lvl: 1, lines: ['x'], values: [] })
    const out = apply(it, 'chaos', ['whittling'])
    expect(out.mods.some((m) => m.id === 'Life3')).toBe(true)
    expect(out.mods.some((m) => m.id === 'Mana1')).toBe(false)
    expect(out.mods).toHaveLength(2)
  })

  it('fracturar exige 4 mods y el fracturado no se quita', () => {
    let it = apply(newItem('Iron Ring', 82), 'alchemy')
    it = apply(it, 'fracture')
    const fr = it.mods.find((m) => m.fractured)!
    expect(fr).toBeTruthy()
    for (let i = 0; i < 3; i++) it = apply(it, 'annul')
    expect(it.mods).toEqual([fr])
    expect(() => apply(it, 'annul')).toThrow(CraftError)
    expect(() => apply(apply(newItem('Iron Ring', 82), 'transmute'), 'fracture')).toThrow(CraftError)
  })

  it('esencias: normal sobre mágico, perfecta sobre raro', () => {
    const magic = apply(newItem('Iron Ring', 82), 'transmute', [])
    magic.mods = [{ id: 'Fire1', t: 'S', group: 'Fire', lvl: 1, lines: ['x'], values: [] }]
    const r = applyEssence(db, magic, db.essences[0], rng).item
    expect(r.rarity).toBe('rare')
    expect(r.mods.find((m) => m.essence)?.id).toBe('EssLifeRing')
    expect(() => applyEssence(db, magic, db.essences[1], rng)).toThrow(CraftError)
    const rare = applyEssence(db, apply(newItem('Iron Ring', 82), 'alchemy'), db.essences[1], rng).item
    expect(rare.mods).toHaveLength(4)
    expect(rare.mods.some((m) => m.id === 'PerfLifeRing')).toBe(true)
    expect(() => applyEssence(db, magic, db.essences[2], rng)).toThrow(CraftError)
  })

  it('desecración: hueco sin revelar, 3 opciones como mucho, revelar y Abyssal Echoes', () => {
    const rare: CraftItem = { ...newItem('Iron Ring', 82), rarity: 'rare' }
    let it = apply(rare, 'desecrate', ['sinistralNecromancy', 'abyssalEchoes'])
    expect(it.mods[0].unrevealed).toBe(true)
    expect(it.reveal!.side).toBe('P')
    expect(it.reveal!.options.sort()).toEqual(['DesP', 'DesP2'])
    expect(() => apply(it, 'exalt')).toThrow(CraftError)
    it = rerollReveal(db, it, rng)
    expect(() => rerollReveal(db, it, rng)).toThrow(CraftError)
    it = chooseReveal(db, it, 'DesP', rng)
    expect(it.reveal).toBeUndefined()
    expect(it.mods[0]).toMatchObject({ id: 'DesP', des: true })
    expect(() => apply(it, 'desecrate')).toThrow(CraftError)
    // Omen of Light solo quita el profanado.
    it.mods.push({ id: 'Fire1', t: 'S', group: 'Fire', lvl: 1, lines: ['x'], values: [] })
    expect(apply(it, 'annul', ['light']).mods.map((m) => m.id)).toEqual(['Fire1'])
    // Sovereign: solo mods de Ulaman.
    expect(apply(rare, 'desecrate', ['sinistralNecromancy', 'sovereign']).reveal!.options).toEqual(['DesP'])
  })

  it('probabilidades con pesos iguales y texto para PoB', () => {
    const it = apply(newItem('Iron Ring', 82), 'transmute')
    const ch = addChances(db, it)
    const sum = [...ch.values()].reduce((a, b) => a + b, 0)
    expect(sum).toBeCloseTo(1)
    expect(ch.has(it.mods[0].id)).toBe(false)
    const txt = itemText(db, apply(it, 'regal'))
    expect(txt).toMatch(/^Rarity: Rare\nObjeto Crafteado\nIron Ring\nItem Level: 82\nImplicits: 1\nAdds 1 to 4/)
    expect(modText({ lines: ['Adds (1-2) to (3-4) Physical Damage'], values: [2, 3] })).toEqual(['Adds 2 to 3 Physical Damage'])
  })

  it('corrupto ya no se puede tocar', () => {
    const it = apply(newItem('Iron Ring', 82), 'vaal')
    expect(it.corrupted).toBe(true)
    expect(() => applyCurrency(db, it, 'transmute', none, rng)).toThrow(CraftError)
  })

  it('importa un objeto copiado (Ctrl+C y Ctrl+Alt+C)', () => {
    const plain = `Item Class: Rings
Rarity: Rare
Grim Loop
Iron Ring
--------
Item Level: 75
--------
Adds 1 to 4 Physical Damage to Attacks (implicit)
--------
+44 to maximum Life
+8% to Fire Resistance (fractured)
+3 to Nothing`
    const r = importItem(db, parseItem(plain))
    expect(r.item).toMatchObject({ base: 'Iron Ring', ilvl: 75, rarity: 'rare' })
    expect(r.item.mods.map((m) => m.id)).toEqual(['Life2', 'Fire1'])
    expect(r.item.mods[0].values).toEqual([44])
    expect(r.item.mods[1].fractured).toBe(true)
    expect(r.unknown).toEqual(['+3 to Nothing'])
    const adv = `Item Class: Rings
Rarity: Magic
Hale Iron Ring of Heat
--------
Item Level: 82
--------
{ Prefix Modifier "Hale" (Tier: 3) — Life }
+15(10-19) to maximum Life
{ Suffix Modifier "of Heat" (Tier: 2) }
+7(6-10)% to Fire Resistance`
    const m = importItem(db, parseItem(adv)).item
    expect(m.rarity).toBe('magic')
    expect(m.mods.map((x) => [x.id, x.t])).toEqual([['Life1', 'P'], ['Fire1', 'S']])
  })

  it('planificador: consigue el objetivo y usa omens / orbes perfectos', () => {
    const it0: CraftItem = { ...newItem('Iron Ring', 82), rarity: 'rare', mods: [{ id: 'Life3', t: 'P', group: 'Life', lvl: 75, lines: ['+(80-89) to maximum Life'], values: [85] }] }
    const goals = [
      { group: 'Life', t: 'P' as const, maxTier: 1, label: 'vida' },
      { group: 'Fire', t: 'S' as const, maxTier: 1, label: 'fuego T1' },
    ]
    const step = nextStep(db, it0, goals, PLAN_VARIANTS[2])
    expect(step).toMatchObject({ kind: 'cur', cur: 'exalt3', omens: ['dextralExaltation'] })
    const r = simulatePlan(db, it0, goals, PLAN_VARIANTS[2], 50, rng)
    expect(r.success).toBe(1)
    // Fire2 es el único sufijo de nivel >= 50: un solo exaltado perfecto.
    expect(r.uses['Perfect Exalted Orb']).toBe(1)
    const basic = simulatePlan(db, it0, goals, PLAN_VARIANTS[0], 200, rng)
    expect(basic.uses['Exalted Orb']).toBeGreaterThan(1)
    expect(basic.uses['Orb of Annulment']).toBeGreaterThan(0)
  })

  it('planificador: avisa si no hay hueco', () => {
    const full: CraftItem = { ...newItem('Iron Ring', 82), rarity: 'rare', mods: ['Fire1', 'Cold1', 'Light1'].map((id) => ({ id, t: 'S' as const, group: id.replace('1', ''), lvl: 1, lines: ['x'], values: [] })) }
    const goals = [...full.mods.map((m) => ({ group: m.group, t: m.t, label: m.id })), { group: 'Str', t: 'S' as const, label: 'fuerza' }]
    expect(nextStep(db, full, goals, PLAN_VARIANTS[1]).kind).toBe('stuck')
  })
})
