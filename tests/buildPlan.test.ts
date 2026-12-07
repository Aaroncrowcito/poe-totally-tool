import { describe, expect, it } from 'vitest'
import {
  commonTitle,
  gemNameFromId,
  groupBuilds,
  labelLevels,
  managedFileName,
  maxStartLevel,
  parseBuild,
  promptFor,
  splitName,
  stageRank,
  versionForLevel,
  type BuildPlan,
} from '../src/shared/buildPlan'

const LINK = 'https://example.com/poe-2/builds/test-grenades-league-starter'
const mk = (name: string, start: number, extra: object = {}) =>
  JSON.stringify({
    name,
    author: 'Someone',
    link: LINK,
    ascendancy: 'Mercenary3',
    passives: [{ id: 'a' }, { id: 'b', level_interval: [start, 100] }],
    skills: [{ id: 'Metadata/Items/Gem/SkillGemExplosiveGrenade', support_skills: [{ id: 'x', level_interval: [3, 100] }] }],
    inventory_slots: [],
    ...extra,
  })

const FILES = [
  { file: 'Uber Endgame - [0.5.5] Grenades Gem.build', text: mk('Uber Endgame - [0.5.5] Grenades Gem', 79) },
  { file: 'ACT 2 - x.build', text: mk('ACT 2 - [0.5.5] Grenades Gemling League ', 24) },
  { file: 'Interludes - x.build', text: '﻿' + mk('Interludes - [0.5.5] Grenades Gemling Le', 59) },
  { file: 'ACT 1 - x.build', text: mk('ACT 1 - [0.5.5] Grenades Gemling League', 16) },
  { file: 'Mid Endgame - x.build', text: mk('Mid Endgame - [0.5.5] Grenades Gemling L', 65) },
  { file: 'ACT 34 - x.build', text: mk('ACT 34 - [0.5.5] Grenades Gemling Leagu', 40) },
  { file: 'Early Endgame - x.build', text: mk('Early Endgame - [0.5.5] Grenades Gemling', 80) },
  { file: 'other.build', text: JSON.stringify({ name: 'Solo build', passives: [] }) },
  { file: 'broken.build', text: '{nope' },
]

describe('buildPlan', () => {
  it('lee builds con BOM y descarta los rotos', () => {
    expect(parseBuild('﻿{"name":"a"}')?.name).toBe('a')
    expect(parseBuild('{nope')).toBeNull()
    expect(parseBuild('{"x":1}')).toBeNull()
  })

  it('calcula el nivel más alto al que empieza algo', () => {
    expect(maxStartLevel(parseBuild(mk('a', 40))!)).toBe(40)
    expect(maxStartLevel({ name: 'a', skills: ['x'] })).toBe(1)
  })

  it('separa etiqueta y título', () => {
    expect(splitName('ACT 1 - [0.5.5] Grenades')).toEqual({ label: 'ACT 1', rest: '[0.5.5] Grenades' })
    expect(splitName('', 'Mi build.build')).toEqual({ label: 'Mi build', rest: 'Mi build' })
    expect(commonTitle(['[0.5.5] Grenades Gemling League', '[0.5.5] Grenades Gemling Le', '[0.5.5] Grenades Gemling'])).toBe('[0.5.5] Grenades Gemling')
    expect(commonTitle(['Grenades Gem', 'Grenades Gemling'])).toBe('Grenades')
  })

  it('ordena por etapa', () => {
    expect(stageRank('ACT 34')).toBeLessThan(stageRank('Interludes')!)
    expect(stageRank('Interludes')).toBeLessThan(stageRank('Early Endgame')!)
    expect(stageRank('Mid Endgame')).toBeLessThan(stageRank('Uber Endgame')!)
    expect(stageRank('Something')).toBeNull()
  })

  it('agrupa las versiones de la misma guía en orden y con niveles crecientes', () => {
    const groups = groupBuilds(FILES)
    expect(groups).toHaveLength(2)
    const g = groups.find((x) => x.link === LINK)!
    expect(g.title).toBe('[0.5.5] Grenades')
    expect(g.versions.map((v) => v.label)).toEqual(['ACT 1', 'ACT 2', 'ACT 34', 'Interludes', 'Early Endgame', 'Mid Endgame', 'Uber Endgame'])
    expect(g.versions.map((v) => v.untilLevel)).toEqual([16, 24, 40, 59, 80, 85, 100])
    expect(groups.find((x) => x.link !== LINK)!.title).toBe('Solo build')
  })

  it('usa los niveles del nombre ("lvl 15-23", "lvl 60+")', () => {
    const files = ['lvl 60+', 'lvl 31-41', 'lvl 1-14', 'lvl 42-59', 'lvl 24-30', 'lvl 15-23'].map((l, i) => ({
      file: l + '.build',
      // Niveles de dentro que no cuadran con el nombre (como en algunas guías): manda el nombre.
      text: mk(l + ' - [1.0] Ice Shot Deadeye', [65, 65, 16, 51, 23, 23][i]),
    }))
    const g = groupBuilds(files)[0]
    expect(g.versions.map((v) => v.label)).toEqual(['lvl 1-14', 'lvl 15-23', 'lvl 24-30', 'lvl 31-41', 'lvl 42-59', 'lvl 60+'])
    expect(g.versions.map((v) => v.untilLevel)).toEqual([14, 23, 30, 41, 59, 100])
    expect(labelLevels('Level 60+')).toEqual({ from: 60, to: undefined })
    expect(labelLevels('ACT 1')).toBeNull()
  })

  it('elige la versión de un nivel', () => {
    const vs = groupBuilds(FILES).find((x) => x.link === LINK)!.versions
    expect(versionForLevel(vs, 1)).toBe(0)
    expect(versionForLevel(vs, 16)).toBe(0)
    expect(versionForLevel(vs, 17)).toBe(1)
    expect(versionForLevel(vs, 95)).toBe(6)
  })

  it('pregunta al pasar el nivel, respeta "esperar" y el personaje', () => {
    const vs = groupBuilds(FILES).find((x) => x.link === LINK)!.versions
    const plan: BuildPlan = { id: 'p', key: 'k', title: 'T', versions: vs, active: 0, character: 'Hero' }
    expect(promptFor(plan, 16, 'Hero')).toBeNull()
    expect(promptFor(plan, 17, 'Hero')).toMatchObject({ from: 'ACT 1', to: 'ACT 2', toIndex: 1, level: 17 })
    expect(promptFor(plan, 17, 'Other')).toBeNull()
    expect(promptFor({ ...plan, snoozedAt: 17 }, 17, 'Hero')).toBeNull()
    expect(promptFor({ ...plan, snoozedAt: 17 }, 18, 'Hero')).not.toBeNull()
    expect(promptFor({ ...plan, active: 6 }, 100, 'Hero')).toBeNull()
  })

  it('nombres de archivo y de gemas', () => {
    expect(managedFileName('a/b: "c"')).toBe('PoE Totally Tool - a b c.build')
    expect(gemNameFromId('Metadata/Items/Gem/SkillGemExplosiveGrenade')).toBe('Explosive Grenade')
    expect(gemNameFromId('Metadata/Items/Gems/SupportGemPrimalArmamentTwo')).toBe('Primal Armament II')
    expect(gemNameFromId('Metadata/Items/Gems/SkillGemHeraldOfAsh')).toBe('Herald of Ash')
    expect(gemNameFromId('Metadata/Items/Gems/SkillGemAscendancyVirtuousBarrier')).toBe('Virtuous Barrier')
  })
})
