import { describe, expect, it } from 'vitest'
import { diagnose, translateWarning } from '../src/shared/buildDiagnostics'
import type { PobSummary } from '../src/shared/pob'

function build(level: number, raw: Record<string, number>, extra: Partial<PobSummary> = {}): PobSummary {
  const slots = ['Weapon 1', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Belt']
  return {
    className: 'Ranger', ascendancy: 'Deadeye', level, mainSkill: 'Lightning Arrow',
    stats: [], minionStats: [], skills: [],
    items: slots.map((slot) => ({ slot, name: 'x', base: 'x', rarity: 'RARE', raw: '' })),
    tree: { points: 0, keystones: [], notables: [], ascendancy: [], nodes: [], alloc: [], overrides: {}, version: '0_4' },
    raw: { Life: 4000, EnergyShield: 1500, FullDPS: 100000, HitChance: 100, PhysicalDamageReduction: 30, ...raw },
    points: { used: 100, available: 100, max: 123, asc: 8, ascMax: 8, ws1: 0, ws2: 0, wsMax: 24 },
    emptySockets: 0, warnings: [], skillType: 'attack',
    ...extra,
  }
}
const ids = (s: PobSummary) => diagnose(s).map((d) => d.id)

describe('diagnóstico de build', () => {
  it('una build sana no da avisos', () => {
    expect(diagnose(build(90, {}))).toEqual([])
  })

  it('resistencias sin cap: crítico a nivel alto y con botón de buscar objetos', () => {
    const [d] = diagnose(build(90, { MissingColdResist: 31, MissingLightningResist: 25 }))
    expect(d.id).toBe('res')
    expect(d.severity).toBe('critical')
    expect(d.detail).toContain('hielo 31 %')
    expect(d.detail).toContain('rayo 25 %')
    expect(d.actions[0]).toMatchObject({ kind: 'reco', kpi: 'res' })
  })

  it('poco que falte es solo aviso', () => {
    expect(diagnose(build(90, { MissingFireResist: 5 }))[0].severity).toBe('warning')
  })

  it('espíritu y atributos', () => {
    const d = diagnose(build(80, { Spirit: 100, SpiritUnreserved: -30, Dex: 100, ReqDex: 150 }))
    expect(d.map((x) => x.id)).toEqual(['spirit', 'attributes'])
    expect(d[0].detail).toContain('130 de 100')
    expect(d[1].detail).toContain('Destreza 100/150')
  })

  it('maná: coste mayor que el libre', () => {
    expect(ids(build(80, { ManaCost: 60, ManaUnreserved: 40 }))).toEqual(['mana-cost'])
  })

  it('precisión solo en ataques', () => {
    expect(ids(build(80, { HitChance: 80 }))).toEqual(['hit'])
    expect(ids(build(80, { HitChance: 80 }, { skillType: 'spell' }))).toEqual([])
  })

  it('vida + escudo según el nivel', () => {
    expect(ids(build(85, { Life: 2000, EnergyShield: 500 }))).toEqual(['pool'])
    expect(ids(build(50, { Life: 800, EnergyShield: 0 }))).toEqual([])
  })

  it('puntos de pasiva y ascendencia', () => {
    const s = build(70, {}, { points: { used: 80, available: 90, max: 123, asc: 4, ascMax: 8, ws1: 0, ws2: 0, wsMax: 24 } })
    expect(ids(s)).toEqual(['points', 'asc-points'])
    expect(ids(build(70, {}, { ascendancy: 'None' }))).toEqual(['no-asc'])
    const over = build(70, {}, { points: { used: 95, available: 90, max: 123, asc: 8, ascMax: 8, ws1: 0, ws2: 0, wsMax: 24 } })
    expect(diagnose(over)[0].title).toContain('5 puntos más')
  })

  it('huecos vacíos y joyas', () => {
    const s = build(60, {}, { emptySockets: 2 })
    s.items = s.items.filter((i) => i.slot !== 'Boots')
    expect(ids(s)).toEqual(['empty-slots', 'sockets'])
    s.items = s.items.filter((i) => i.slot !== 'Weapon 1')
    expect(diagnose(s)[0].severity).toBe('critical')
  })

  it('avisos de PoB traducidos y sin repetir lo que ya cubren las reglas', () => {
    expect(translateWarning('You do not meet the Dexterity requirement of Lightning Arrow')).toBeNull()
    expect(translateWarning('You do not have enough Mana to use: Spark')).toBe('No tienes maná suficiente para usar Spark.')
    expect(translateWarning('You have 3 Weapon set 2 passives available')).toBe('Te quedan 3 pasivas del set de armas 2 por asignar.')
    const s = build(90, {}, { warnings: ['You have 3 Weapon set 2 passives available', 'Your unreserved Spirit is negative'] })
    expect(diagnose(s).map((d) => d.detail)).toEqual(['Te quedan 3 pasivas del set de armas 2 por asignar.'])
  })

  it('ordena de más grave a menos', () => {
    const s = build(90, { MissingFireResist: 5, Spirit: 100, SpiritUnreserved: -1 }, { emptySockets: 1 })
    expect(diagnose(s).map((d) => d.severity)).toEqual(['critical', 'warning', 'tip'])
  })
})
