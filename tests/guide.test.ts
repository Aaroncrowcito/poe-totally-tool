import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import {
  actOf,
  buildAreaIndex,
  buildHintIndex,
  flattenGuide,
  GUIDE_COLORS,
  parseRecommendation,
  renderLine,
  targetOf,
  type RawGuide,
} from '../src/shared/guide'
import { AREAS, ASSETS, DEFAULT_GUIDE, layoutsFor } from '../src/shared/guideData'
import { GUIDE_REV, guideVariantKey, initialState, migrateGuide, nextVisible, onAreaEntered, resyncPage } from '../src/shared/leveling'
import { parseLogLine } from '../src/shared/clientLog'

const ctx = { areas: buildAreaIndex(AREAS), hints: buildHintIndex(ASSETS.hints), currentAct: '1' }
const text = (line: string) =>
  renderLine(line, ctx).parts.map((p) => (p.type === 'img' ? `[${p.name}]` : p.text)).join(' ')

describe('guide: render', () => {
  it('zonas con su nombre y color', () => {
    const l = renderLine('enter areaidg1_7 ;; cemetery of the eternals', ctx)
    expect(l.parts).toEqual([
      { type: 'text', text: 'Enter', color: GUIDE_COLORS.text, hint: undefined, space: false },
      { type: 'text', text: 'Cemetery of Eternals', color: GUIDE_COLORS.area, hint: undefined, space: true },
    ])
  })

  it('jefes, iconos, objetos de misión y colores', () => {
    const l = renderLine('kill (img:checkpoint) asinia (quest:(key_piece))', ctx)
    expect(l.parts[0]).toMatchObject({ text: 'Kill' })
    expect(l.parts[1]).toEqual({ type: 'img', name: 'checkpoint' })
    expect(l.parts[3]).toMatchObject({ text: '(Key Piece)', color: GUIDE_COLORS.quest })
    const c = renderLine('optional: (img:artificer) (color:cc99ff)league', ctx)
    expect(c.optional).toBe(true)
    expect(c.parts[1]).toMatchObject({ text: 'League', color: '#cc99ff' })
  })

  it('antepone el acto cuando la zona es de otro acto', () => {
    expect(text('enter areaidg2_1 ;; vastiri outskirts')).toBe('Enter Acto 2 | Vastiri Outskirts')
  })

  it('pistas: más pequeñas y sin el marcado', () => {
    const l = renderLine('(hint)__ when it opens, (color:cc99ff)esc:_respawn', ctx)
    expect(l.hint).toBe(true)
    expect(text('(hint)__ when it opens, (color:cc99ff)esc:_respawn')).toBe('When it opens , Esc: Respawn')
  })

  it('ninguna línea de la guía incluida deja marcado sin procesar', () => {
    for (const page of DEFAULT_GUIDE.flat()) {
      for (const line of Array.isArray(page) ? page : page.lines) {
        const t = text(line)
        expect(t, line).not.toMatch(/\(img:|\(quest:|\(color:|areaid|\(hint\)|;;/)
      }
    }
  })

  it('todos los iconos usados existen', () => {
    const icons = new Set(ASSETS.icons)
    for (const page of DEFAULT_GUIDE.flat()) {
      for (const line of Array.isArray(page) ? page : page.lines) {
        for (const p of renderLine(line, ctx).parts) if (p.type === 'img') expect(icons.has(p.name), p.name).toBe(true)
      }
    }
  })
})

describe('guide: páginas y opciones', () => {
  const guide: RawGuide = [
    [
      ['a', 'enter areaidg1_2 ;; clearfell'],
      [
        'leaguestart: (img:portal) areaidg1_town ;; town',
        '(hint)__ solo en liga',
        'twinkrun: enter areaidg1_11 ;; hunting grounds',
      ],
      { condition: ['league-start', 'yes'], lines: ['optional: algo', 'enter areaidg1_3 ;; mud'] },
    ],
  ]

  it('filtra según inicio de liga y opcionales', () => {
    const ls = flattenGuide(guide, { leagueStart: true, optionals: false })
    expect(ls[1].lines).toEqual(['leaguestart: (img:portal) areaidg1_town ;; town', '(hint)__ solo en liga'])
    expect(ls[1].target).toBe('g1_town')
    expect(ls[2]).toMatchObject({ visible: true, lines: ['enter areaidg1_3 ;; mud'] })

    const twink = flattenGuide(guide, { leagueStart: false, optionals: true })
    expect(twink[1].lines).toEqual(['twinkrun: enter areaidg1_11 ;; hunting grounds'])
    expect(twink[1].target).toBe('g1_11')
    expect(twink[2].visible).toBe(false)
  })

  it('el objetivo ignora las pistas', () => {
    expect(targetOf(['enter areaidg1_2', '(hint)__ areaidg1_3'])).toBe('g1_2')
  })

  it('niveles recomendados y actos', () => {
    expect(parseRecommendation('13+ | 14')).toEqual({ enter: 13, leave: 14 })
    expect(actOf('g3_2_1')).toBe('3')
    expect(actOf('p2_town')).toBe('I')
    expect(actOf('hideoutlimestone')).toBeUndefined()
  })
})

describe('leveling: avance', () => {
  const pages = flattenGuide(DEFAULT_GUIDE, { leagueStart: true, optionals: false })

  it('avanza al entrar en la zona objetivo y no retrocede', () => {
    let s = initialState()
    const first = nextVisible(pages, 0)
    s = onAreaEntered(pages, { ...s, page: first }, pages[first].target!, 1, 1000)
    expect(s.page).toBeGreaterThan(first)
    const after = s.page
    s = onAreaEntered(pages, s, 'g1_1', 1, 2000) // volver atrás no cambia la página
    expect(s.page).toBe(after)
  })

  const vis = pages.filter((p) => p.visible)
  const pageOf = (target: string) => pages.findIndex((p) => p.visible && p.target === target)

  it('se recoloca si apareces en una zona mucho más adelante', () => {
    let s = { ...initialState(), page: nextVisible(pages, 0) }
    // Guía en el primer paso, pero el personaje ya está en el acto 2 (Valle de los Titanes).
    s = onAreaEntered(pages, s, 'g2_6', 22, 1000)
    expect(s.page).toBe(nextVisible(pages, pageOf('g2_6') + 1))
    // Y desde ahí sigue avanzando con normalidad.
    const target = pages[s.page].target
    if (target) expect(onAreaEntered(pages, s, target, 23, 2000).page).toBeGreaterThan(s.page)
  })

  it('los pueblos no recolocan la guía', () => {
    const s = { ...initialState(), page: nextVisible(pages, 0) }
    expect(onAreaEntered(pages, s, 'g3_town', 30, 1000).page).toBe(s.page)
    expect(onAreaEntered(pages, s, 'hideoutfelled', 30, 1000).page).toBe(s.page)
  })

  it('volver a una zona anterior no mueve la guía', () => {
    const at = pageOf('g2_6') + 1
    const s = { ...initialState(), page: at }
    expect(onAreaEntered(pages, s, 'g1_12', 10, 1000).page).toBe(at)
  })

  it('personaje nuevo: la primera zona con la guía avanzada vuelve al principio', () => {
    const s = { ...initialState(), page: pageOf('g3_5') }
    expect(onAreaEntered(pages, s, 'g1_1', 1, 1000).page).toBe(nextVisible(pages, 0))
    expect(vis.length).toBeGreaterThan(90)
  })

  it('timers por acto', () => {
    let s = initialState()
    s = onAreaEntered(pages, s, 'g1_1', 1, 0)
    s = onAreaEntered(pages, s, 'g2_1', 14, 60_000)
    expect(s.actSplits['1']).toBe(60_000)
    expect(s.currentAct).toBe('2')
  })

  // Reproduce el Client.txt real del usuario si existe en este equipo.
  const LOG = 'C:/Program Files (x86)/Steam/steamapps/common/Path of Exile 2/logs/Client.txt'
  it.skipIf(!existsSync(LOG))('recorre una campaña real del Client.txt sin atascarse', () => {
    const events = readFileSync(LOG, 'utf8')
      .split(/\r?\n/)
      .map(parseLogLine)
      .filter((e): e is Extract<ReturnType<typeof parseLogLine>, { type: 'area' }> => e?.type === 'area')
    // La campaña más larga del log (de un G1_1 al siguiente).
    const starts = events.flatMap((e, i) => (e.areaId === 'g1_1' ? [i] : []))
    if (!starts.length) return
    const ends = [...starts.slice(1), events.length]
    const best = starts.reduce((b, s, i) => (ends[i] - s > ends[b] - starts[b] ? i : b), 0)
    const start = starts[best]
    const end = ends[best]
    let s = initialState()
    let maxPage = 0
    for (const e of events.slice(start, end)) {
      s = onAreaEntered(pages, s, e.areaId, e.areaLevel)
      maxPage = Math.max(maxPage, s.page)
    }
    console.log(`Campaña real: ${end - start} zonas -> página ${s.page}/${pages.length}`)
    expect(maxPage).toBeGreaterThan(10)
  })
})

describe('layouts', () => {
  it('agrupa los layouts en árbol', () => {
    const tree = layoutsFor('g1_13_1')
    expect(tree.map((n) => n.key)).toContain('2')
    const two = tree.find((n) => n.key === '2')!
    expect(two.children.map((c) => c.key)).toEqual(['2_1', '2_2', '2_3'])
    expect(two.children[0].children.map((c) => c.key)).toEqual(['2_1_1', '2_1_2', '2_1_3'])
  })
  it('zonas sin layouts', () => {
    expect(layoutsFor('g1_town')).toEqual([])
  })
})

describe('guide: mayúsculas', () => {
  it('formato título con palabras cortas en minúscula', async () => {
    const { titleCase } = await import('../src/shared/guide')
    expect(titleCase('the bloated miller')).toBe('The Bloated Miller')
    expect(titleCase('cemetery of the eternals')).toBe('Cemetery of the Eternals')
    expect(titleCase('Acto 2 | the red vale')).toBe('Acto 2 | The Red Vale')
  })
})

describe('guía de la 1.0', () => {
  const pages = flattenGuide(DEFAULT_GUIDE, { leagueStart: true, optionals: false })
  it('el progreso de la guía de antes se recoloca por la última zona', () => {
    const old = { ...initialState(), guideRev: undefined, page: 130, areaId: 'g2_6', splits: { pg5: 1000 } }
    const m = migrateGuide(pages, old)!
    expect(m.guideRev).toBe(GUIDE_REV)
    expect(m.page).toBeLessThan(pages.length)
    expect(m.page).toBe(resyncPage(pages, 0, 'g2_6'))
    expect(m.splits).toEqual({})
  })
  it('sin zona conocida vuelve al principio; con la guía nueva no se toca', () => {
    expect(migrateGuide(pages, { ...initialState(), guideRev: undefined, page: 120 })!.page).toBe(nextVisible(pages, 0))
    expect(migrateGuide(pages, { ...initialState(), page: 40 })).toBeNull()
  })
  it('los PB de la guía nueva van aparte de los de antes', () => {
    expect(guideVariantKey(false, { leagueStart: true, optionals: false })).not.toBe('d|true|false')
  })
})

