import { describe, expect, it } from 'vitest'
import { buildPriceIndex, findRewardRows, formatReward, matchItem, splitQty, type OcrLine } from '../src/shared/rewardPrices'

// Precios inventados (en exaltadas) con los nombres reales de poe.ninja.
const idx = buildPriceIndex({
  'Chaos Orb': 22.4,
  "Olroth's Saga": 202,
  "Vorana's Saga": 6.3,
  "Uhtred's Saga": 1.07,
  "Medved's Saga": 21.3,
  "Artificer's Orb": 1.2,
  'Greater Robust Rune': 5.5,
  'Greater Resolve Rune': 5.6,
  "Saqawal's Rune of Memory": 40,
  "Saqawal's Rune of the Sky": 12,
  "Saqawal's Rune of Erosion": 9,
  'Divine Orb': 180,
})
const L = (x: number, y: number, right: number, text: string): OcrLine => ({ text, x, y, w: right - x, h: 28 })

// Lo que leyó el OCR de Windows (motor en español) en las dos capturas de la ventana de Expedición.
const shot1 = [
  L(286, 43, 522, 'Ruweshape Coaliwaüows'),
  L(582, 159, 749, '10x Chaos Orb'),
  L(563, 273, 748, "IX Olroth's Saga"),
  L(554, 387, 763, "IX Vorana's Saga t"),
  L(557, 501, 748, "IX Uhtred's Saga"),
  L(547, 615, 748, "IX Medved's Saga"),
  L(552, 676, 749, "3x Artificer's Orb"),
  L(472, 743, 749, 'IX Greater Robust Rune'),
  L(467, 809, 749, 'IX Greater Resolve Rune'),
  L(868, 155, 1103, '224 (22.4 each)'),
  L(868, 614, 930, '21.3'),
]
const shot2 = [
  L(482, 167, 575, 'iwaüows'),
  L(353, 280, 776, "IX Saqawal's Rune of Memory"),
  L(370, 394, 777, "IX Saqawal's Rune of the Sky"),
  L(366, 508, 773, "IX Saqawal's Rune of Erosion"),
  L(585, 618, 775, 'Verisium Pile'),
  L(496, 730, 775, 'Skill: Rain of Blades'),
  L(437, 847, 774, 'Support: Runic Infusion'),
  L(950, 94, 1356, "SAQAWAL'S RUNE OF MEMORY"),
  L(1122, 150, 1182, 'RUNE'),
  L(915, 269, 1387, 'HELMETS•. 2% INCREASED EXPERIENCE GAIN'),
]

describe('precios de recompensas en pantalla', () => {
  it('cantidad: "10x", y "IX"/"lx" del OCR cuentan como 1', () => {
    expect(splitQty('10x Chaos Orb')).toEqual({ qty: 10, rest: 'Chaos Orb' })
    expect(splitQty("IX Olroth's Saga")).toEqual({ qty: 1, rest: "Olroth's Saga" })
    expect(splitQty('lx Divine Orb').qty).toBe(1)
    expect(splitQty('Verisium Pile')).toEqual({ qty: 1, rest: 'Verisium Pile' })
  })

  it('tolera errores del OCR y basura al final', () => {
    expect(matchItem("Vorana's Saga t", idx)?.[0]).toBe("Vorana's Saga")
    expect(matchItem("Olroths Saga", idx)?.[0]).toBe("Olroth's Saga")
    expect(matchItem('Greater Robust Rurie', idx)?.[0]).toBe('Greater Robust Rune')
    expect(matchItem('Rain of Blades', idx)).toBeNull()
  })

  it('lee las filas de la primera captura con su cantidad', () => {
    const rows = findRewardRows(shot1, idx, 1212)
    expect(rows.map((r) => [r.qty, r.name])).toEqual([
      [10, 'Chaos Orb'],
      [1, "Olroth's Saga"],
      [1, "Vorana's Saga"],
      [1, "Uhtred's Saga"],
      [1, "Medved's Saga"],
      [3, "Artificer's Orb"],
      [1, 'Greater Robust Rune'],
      [1, 'Greater Resolve Rune'],
    ])
  })

  it('en la segunda, el tooltip no cuenta y las filas sin precio salen sin precio', () => {
    const rows = findRewardRows(shot2, idx, 1590)
    expect(rows.map((r) => [r.name, r.each !== undefined])).toEqual([
      ["Saqawal's Rune of Memory", true],
      ["Saqawal's Rune of the Sky", true],
      ["Saqawal's Rune of Erosion", true],
      ['Verisium Pile', false],
      ['Skill: Rain of Blades', false],
      ['Support: Runic Infusion', false],
    ])
  })

  it('las filas de gema llevan el nombre de la gema para buscarla en trade', () => {
    const rows = findRewardRows(shot2, idx, 1590)
    expect(rows.filter((r) => r.gem).map((r) => r.gem)).toEqual(['Rain of Blades', 'Runic Infusion'])
    expect(rows.find((r) => r.name === 'Verisium Pile')?.gem).toBeUndefined()
  })

  it('sin lista en pantalla no hay filas', () => {
    expect(findRewardRows(shot2.slice(7), idx, 1590)).toEqual([])
  })

  it('formato: total y por unidad; en divinas si pasa de una', () => {
    const row = { name: "Artificer's Orb", qty: 3, each: 1.2, right: 0, y: 0, h: 0 }
    expect(formatReward(row, 180)).toEqual({ text: '3.6 (1.2 c/u)', unit: 'ex' })
    expect(formatReward({ ...row, name: 'Chaos Orb', qty: 10, each: 22.4 }, 180)).toEqual({ text: '1.24 (0.12 c/u)', unit: 'div' })
    expect(formatReward({ ...row, qty: 1, each: 202 }, 180)).toEqual({ text: '1.12', unit: 'div' })
    expect(formatReward({ ...row, each: undefined }, 180)).toBeNull()
    // Precio sacado de anuncios de trade: aproximado.
    expect(formatReward({ ...row, qty: 1, each: 4.3, approx: true }, 180)).toEqual({ text: '~4.3', unit: 'ex' })
  })

  it('formato en caos: convierte con el precio del Chaos Orb y pasa a divinas igual', () => {
    const row = { name: "Artificer's Orb", qty: 3, each: 1.2, right: 0, y: 0, h: 0 }
    const chaos = { unit: 'c' as const, ex: 0.5 }
    expect(formatReward(row, 180, chaos)).toEqual({ text: '7.2 (2.4 c/u)', unit: 'c' })
    expect(formatReward({ ...row, qty: 1, each: 202 }, 180, chaos)).toEqual({ text: '1.12', unit: 'div' })
    // Sin precio del caos: en exaltadas.
    expect(formatReward(row, 180, { unit: 'c', ex: 0 })).toEqual({ text: '3.6 (1.2 c/u)', unit: 'ex' })
  })
})
