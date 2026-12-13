import { describe, expect, it } from 'vitest'
import { flattenGuide, type RawGuide } from '../src/shared/guide'
import { initialState, onAreaEntered, onZoneLoaded } from '../src/shared/leveling'
import { DEFAULT_GUIDE } from '../src/shared/guideData'
import { bossesOf, elapsed, formatDelta, formatTimer, splitList, splitRows, sumOfBest, togglePause } from '../src/shared/speedrun'

const guide: RawGuide = [
  [['enter areaidg1_1 ;; riverbank'], ['kill the_bloated_miller', 'enter areaidg1_town ;; clearfell encampment'], ['enter areaidg1_2 ;; clearfell']],
  [['optional: arena:devourer', 'kill (img:checkpoint) beira', 'enter areaidg2_town ;; caravan'], ['kill (color:cc99ff)hyenas', 'enter areaidg2_1 ;; road']],
]
const pages = flattenGuide(guide, { leagueStart: true, optionals: false })
const pages2 = flattenGuide([...guide.slice(0, 1), [...guide[1], ['kill jamanra', 'portal to areaidg2_town ;; caravan'], ['enter areaidg2_2 ;; desert']]], { leagueStart: true, optionals: false })

describe('speedrun', () => {
  it('saca los jefes de las líneas de la guía', () => {
    expect(bossesOf('kill (img:checkpoint) beira')).toEqual(['beira'])
    expect(bossesOf('optional: arena:devourer in x')).toEqual([])
    expect(bossesOf('kill (color:cc99ff)hyenas (quest:(relic)) || kill (img:checkpoint) ekbab (quest:(tusks))')).toEqual(['ekbab'])
    expect(bossesOf('floor 1: kill (img:checkpoint) candlemass || floor 3: kill (img:checkpoint) geonor')).toEqual(['candlemass', 'geonor'])
    expect(bossesOf('kill torvian: areaidg4_10 ;; the excavation')).toEqual(['torvian'])
  })

  it('splits por jefe y por acto', () => {
    expect(splitList(pages, 'boss').map((s) => s.label)).toEqual(['The Bloated Miller', 'Beira'])
    expect(splitList(pages, 'act').map((s) => s.label)).toEqual(['Acto 1', 'Acto 2'])
    // Zona y jefe: una por zona de la ruta, con el jefe de ese tramo.
    const names: Record<string, string> = { g1_1: 'Riverbank', g1_town: 'Clearfell Encampment', g1_2: 'Clearfell', g2_town: 'Caravan', g2_1: 'Road', g2_2: 'Desert' }
    expect(splitList(pages2, 'zone', (id) => names[id]).map((s) => [s.label, s.boss])).toEqual([
      ['Riverbank', undefined],
      ['Clearfell Encampment', 'The Bloated Miller'],
      ['Clearfell', undefined],
      ['Caravan', 'Beira'],
      ['Road', undefined],
      // La vuelta a la caravana no es un split nuevo: Jamanra pasa a la siguiente zona.
      ['Desert', 'Jamanra'],
    ])
    // La guía de la 1.0 (sin interludios) tiene decenas de jefes y un split por acto (1 a 4).
    const real = flattenGuide(DEFAULT_GUIDE, { leagueStart: true, optionals: false })
    expect(splitList(real, 'boss').length).toBeGreaterThan(20)
    expect(splitList(real, 'act').length).toBe(4)
    const zones = splitList(real, 'zone')
    expect(new Set(zones.map((z) => z.label)).size).toBe(zones.length)
  })

  it('marca splits al avanzar la guía, guarda el PB y los mejores segmentos', () => {
    let s = initialState()
    s.speedrun.on = true
    s.speedrun.mode = 'boss'
    s = onAreaEntered(pages, s, 'g1_1', 1, -3_000, 'v') // se genera la zona: aún en la pantalla de carga
    expect(s.runStartedAt).toBeUndefined()
    s = onZoneLoaded(s, 0) // fin de la carga: empieza el run
    s = onAreaEntered(pages, s, 'g1_town', 1, 60_000, 'v') // Miller
    expect(s.splits.pg1).toBe(60_000)
    s = togglePause(s, 70_000)
    s = togglePause(s, 100_000) // 30 s pausado
    expect(elapsed(s, 100_000)).toBe(70_000)
    s = onAreaEntered(pages, s, 'g1_2', 1, 110_000, 'v')
    s = onAreaEntered(pages, s, 'g2_town', 1, 200_000, 'v') // Beira: último split
    expect(s.finished).toBe(170_000)
    const pb = s.speedrun.pbs['v|boss']
    expect(pb.total).toBe(170_000)
    expect(s.speedrun.golds['v|boss']).toEqual({ pg1: 60_000, pg3: 110_000 })

    // Segundo run, más lento al principio y más rápido al final.
    let r = initialState(s)
    expect(r.speedrun.pbs['v|boss'].total).toBe(170_000)
    r = onAreaEntered(pages, r, 'g1_1', 1, -2_000, 'v')
    r = onZoneLoaded(r, 0)
    r = onAreaEntered(pages, r, 'g1_town', 1, 65_000, 'v')
    r = onAreaEntered(pages, r, 'g2_town', 1, 150_000, 'v')
    expect(r.finished).toBe(150_000)
    expect(r.speedrun.pbs['v|boss'].total).toBe(150_000)
    expect(r.speedrun.golds['v|boss']).toEqual({ pg1: 60_000, pg3: 85_000 })

    const rows = splitRows(splitList(pages, 'boss'), r.splits, pb, r.speedrun.golds['v|boss'])
    expect(rows.map((x) => [x.delta, x.gold])).toEqual([[5_000, false], [-20_000, true]])
    expect(sumOfBest(splitList(pages, 'boss'), r.speedrun.golds['v|boss'])).toBe(145_000)
  })

  it('formatea los tiempos', () => {
    expect(formatTimer(3_723_456)).toBe('1:02:03.4')
    expect(formatTimer(65_000)).toBe('1:05.0')
    expect(formatDelta(-12_300)).toBe('−12.3')
    expect(formatDelta(65_000)).toBe('+1:05')
  })
})

describe('modo streamer', () => {
  it('Esc para el cronómetro y seguir jugando lo reanuda; la pausa manual no se toca', async () => {
    const { onMenuInput, togglePause, elapsed } = await import('../src/shared/speedrun')
    let s = { runStartedAt: 0 } as { runStartedAt?: number; pausedAt?: number; pausedMs?: number; pauseReason?: 'manual' | 'menu' }
    s = onMenuInput(s, 'other', 1_000)
    expect(s.pausedAt).toBeUndefined()
    s = onMenuInput(s, 'escape', 10_000)
    expect(s.pauseReason).toBe('menu')
    s = onMenuInput(s, 'escape', 40_000) // cierra el menú
    expect(elapsed(s, 50_000)).toBe(20_000)
    s = onMenuInput(s, 'escape', 50_000)
    s = onMenuInput(s, 'other', 55_000) // clic en "Reanudar"
    expect(s.pausedAt).toBeUndefined()
    expect(elapsed(s, 60_000)).toBe(25_000)
    s = togglePause(s, 60_000) // pausa a mano
    s = onMenuInput(s, 'other', 70_000)
    s = onMenuInput(s, 'escape', 80_000)
    expect(s.pauseReason).toBe('manual')
  })
})

describe('inicio del run', () => {
  it('empieza al acabar la pantalla de carga de la primera zona', async () => {
    const { parseLogLine } = await import('../src/shared/clientLog')
    expect(parseLogLine('2026/12/05 11:03:57 868938470 4cba6a95 [INFO Client 57096] [LOADING SCREEN] (The Riverbank) Duration = 1.90377 seconds')).toEqual({
      type: 'loaded',
      zone: 'The Riverbank',
      seconds: 1.90377,
      time: '2026/12/05 11:03:57',
    })
    // Sin la línea de carga, empieza al entrar en la siguiente zona con la hora de la primera.
    let s = onAreaEntered(pages, initialState(), 'g1_1', 1, 1_000, 'v')
    s = onAreaEntered(pages, s, 'g1_town', 1, 50_000, 'v')
    expect(s.runStartedAt).toBe(1_000)
  })
})

describe('salir del personaje', () => {
  it('para el cronómetro al volver a la selección de personajes y sigue al acabar la carga', async () => {
    const { parseLogLine } = await import('../src/shared/clientLog')
    const { onAway, onBack, onMenuInput, togglePause, elapsed } = await import('../src/shared/speedrun')
    expect(parseLogLine('2026/12/05 11:19:50 869891126 4f3e4d2c [INFO Client 57096] Async connecting to mil.login.pathofexile2.com:21270')?.type).toBe('logout')
    let s = { runStartedAt: 0 } as Parameters<typeof onAway>[0]
    s = onAway(s, 60_000)
    expect(s.pauseReason).toBe('away')
    s = onMenuInput(s, 'other', 70_000) // teclas en la selección de personaje: no reanudan
    expect(s.pausedAt).toBe(60_000)
    s = onBack(s, 120_000)
    expect(elapsed(s, 130_000)).toBe(70_000)
    // Una pausa del menú pasa a "fuera"; una manual se respeta.
    s = onMenuInput(s, 'escape', 130_000)
    s = onAway(s, 131_000)
    expect(s.pauseReason).toBe('away')
    s = onBack(togglePause(onBack(s, 140_000), 150_000), 160_000)
    expect(s.pauseReason).toBe('manual')
  })
})

describe('actualizaciones', () => {
  it('compara versiones', async () => {
    const { isNewer } = await import('../src/shared/update')
    expect(isNewer('0.4.0', '0.3.0')).toBe(true)
    expect(isNewer('0.3.10', '0.3.9')).toBe(true)
    expect(isNewer('0.3.0', '0.3.0')).toBe(false)
    expect(isNewer('0.2.9', '0.3.0')).toBe(false)
  })
})
