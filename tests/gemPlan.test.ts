import { describe, expect, it } from 'vitest'
import { gemQueue, nextGem, upcoming, type PlanGem, type PlanSet } from '../src/shared/gemPlan'

const gem = (name: string, kind: PlanGem['kind'], tier: number, extra: Partial<PlanGem> = {}): PlanGem => ({ name, kind, tier, level: 1, enabled: true, ...extra })

const sets: PlanSet[] = [
  {
    id: 1, title: 'Acto 1', active: false,
    groups: [
      { label: 'Secundaria', enabled: true, main: false, gems: [gem('Frost Bomb', 'skill', 3), gem('Herald of Ice', 'spirit', 4)] },
      { label: 'Principal', enabled: true, main: true, gems: [gem('Lightning Arrow', 'skill', 1), gem('Fork', 'support', 3), gem('Martial Tempo', 'support', 1)] },
    ],
  },
  {
    id: 2, title: 'Endgame', active: true,
    groups: [
      { label: 'Principal', enabled: true, main: true, gems: [gem('Fork', 'support', 3), gem('Lightning Rod', 'skill', 9), gem('Lineage', 'support', 0)] },
      { label: 'Apagado', enabled: false, main: false, gems: [gem('Off', 'skill', 1)] },
    ],
  },
]

describe('plan de gemas', () => {
  it('ordena por set, grupo principal primero y habilidad antes que soportes, sin repetir', () => {
    const { queue, notCut } = gemQueue(sets)
    expect(queue.map((g) => g.name)).toEqual(['Lightning Arrow', 'Fork', 'Martial Tempo', 'Frost Bomb', 'Herald of Ice', 'Lightning Rod'])
    expect(notCut.map((g) => g.name)).toEqual(['Lineage'])
    expect(queue.find((g) => g.name === 'Fork')!.set).toBe('Acto 1')
  })

  it('filtra por skill set', () => {
    expect(gemQueue(sets, [2]).queue.map((g) => g.name)).toEqual(['Lightning Rod', 'Fork'])
  })

  it('próxima gema según lo tallado y el nivel de la Uncut', () => {
    const { queue } = gemQueue(sets)
    expect(nextGem(queue, 'skill', [])?.name).toBe('Lightning Arrow')
    expect(nextGem(queue, 'skill', ['Lightning Arrow'])?.name).toBe('Frost Bomb')
    // Con una Uncut de nivel 1 no se puede tallar Frost Bomb (tier 3) ni Lightning Rod (tier 9).
    expect(nextGem(queue, 'skill', ['Lightning Arrow'], 1)).toBeNull()
    expect(nextGem(queue, 'support', [], 1)?.name).toBe('Martial Tempo')
    expect(nextGem(queue, 'spirit', [])?.name).toBe('Herald of Ice')
    expect(upcoming(queue, 'skill', ['Lightning Arrow']).map((g) => g.name)).toEqual(['Frost Bomb', 'Lightning Rod'])
  })
})
