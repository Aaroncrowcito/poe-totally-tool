import { describe, expect, it } from 'vitest'
import dict from '../src/shared/data/i18n/es-game.json'
import { buildModIndex, translateMod, type GameDict } from '../src/shared/gameText'

const d = dict as unknown as GameDict
const idx = buildModIndex(d)

describe('texto oficial del juego en español', () => {
  it('traduce nombres de objetos con el diccionario del juego', () => {
    expect(d.names['Divine Orb']).toBe('Orbe divino')
    expect(d.names['Exalted Orb']).toBe('Orbe exaltado')
  })
  it('traduce mods conservando los números', () => {
    expect(translateMod('+52 to maximum Life', idx)).toBe('+52 a la vida máxima')
    expect(translateMod('+(45-60) to maximum Life', idx)).toBe('+(45-60) a la vida máxima')
    expect(translateMod('32% increased Armour, Evasion and Energy Shield', idx)).toBe('Armadura, evasión y escudo de energía aumentados un 32%')
    expect(translateMod('+12% to all Elemental Resistances', idx)).toBe('+12% a todas las resistencias elementales')
    expect(translateMod('+[EnergyShield|Energy Shield]', idx)).toBe('+Energy Shield')
  })
  it('deja en inglés lo que no está en el diccionario', () => {
    expect(translateMod('Something nobody wrote', idx)).toBe('Something nobody wrote')
  })
})

describe('mods con texto de la interfaz del juego', () => {
  const idx = buildModIndex({ names: {}, client: {}, mods: { '{0}% increased maximum Mana': 'maná máximo aumentado un {0}%' } })
  const extras = { prefixes: [['Bonded:', 'Chamánico:']] as [string, string][], grantedSkill: 'Otorga la habilidad: {{0 nivel {1}}}' }
  it('traduce el prefijo y el resto de la línea', () => {
    expect(translateMod('Bonded: 20% increased maximum Mana', idx, {}, extras)).toBe('Chamánico: maná máximo aumentado un 20%')
  })
  it('habilidad otorgada con su nombre oficial', () => {
    expect(translateMod('Grants Skill: Level 19 The Stars Answer', idx, { 'The Stars Answer': 'Las estrellas responden' }, extras)).toBe(
      'Otorga la habilidad: Las estrellas responden nivel 19',
    )
  })
})
