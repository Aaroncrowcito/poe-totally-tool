import { describe, expect, it } from 'vitest'
import en from '../src/shared/data/regex/en.json'
import es from '../src/shared/data/regex/es.json'
import { atLeast, between, uniqueToken, type RegexData } from '../src/shared/regexGen'
import { buildItem, buildRelic, buildTablet, buildVendor, buildWaystone, waystoneTokens, relicTokens, tabletTokens } from '../src/shared/regexBuilders'

const EN = en as RegexData
const ES = es as RegexData
const re = (n: string) => new RegExp('^' + n + '$')

describe('números', () => {
  it('atLeast casa con >= n y no con menos', () => {
    for (const n of [1, 5, 9, 10, 37, 45, 90, 99, 100, 120]) {
      const r = re(atLeast(n))
      for (let k = 0; k <= 300; k++) expect(r.test(String(k)), `${n} vs ${k}`).toBe(k >= n)
    }
  })
  it('round redondea a la decena', () => {
    expect(re(atLeast(47, true)).test('40')).toBe(true)
  })
  it('between', () => {
    expect(between(14, 16)).toBe('(14|15|16)')
  })
})

describe('términos únicos', () => {
  it('elige el trozo más corto que no está en los demás', () => {
    const t = uniqueToken(['#% increased Fire Damage'], ['#% increased Cold Damage', '#% increased Fire Resistance'])
    expect(t).toBeTruthy()
    expect('#% increased fire damage'.includes(t!)).toBe(true)
    expect('#% increased cold damage'.includes(t!)).toBe(false)
    expect('#% increased fire resistance'.includes(t!)).toBe(false)
  })
  for (const [name, d] of [['en', EN], ['es', ES]] as const) {
    it(`cada mod de waystone, tablet y reliquia tiene un término propio (${name})`, () => {
      for (const [mods, tok] of [[d.waystone, waystoneTokens(d)], [d.tablet, tabletTokens(d)], [d.relic, relicTokens(d)]] as const) {
        // Texto como en el juego: '#' es un número.
        const texts = mods.map((m) => [...m.lines, ...(m.alt ?? [])].join('\n').toLowerCase().replace(/#/g, '10'))
        mods.forEach((m, i) => {
          const t = tok.get(m.id + '|' + m.lines.join('\n'))!
          const r = new RegExp(t)
          expect(r.test(texts[i]), `${t} en ${texts[i]}`).toBe(true)
          // No debe casar con otros mods (salvo los que contienen este mismo texto, p. ej. uno de dos líneas).
          texts.forEach((o, k) => {
            const own = m.lines.map((l) => l.toLowerCase().replace(/#/g, '10'))
            if (k !== i && !own.some((l) => o.includes(l))) expect(r.test(o), `${t} casa también con ${o}`).toBe(false)
          })
        })
      }
    })
  }
})

describe('generadores', () => {
  it('waystone: evitar, querer y propiedades', () => {
    const k = (m: { id: string; lines: string[] }) => m.id + '|' + m.lines.join('\n')
    const r = buildWaystone(EN, {
      avoid: [k(EN.waystone[0])], want: [k(EN.waystone[3])], wantMode: 'any', itemRarity: 50, packSize: null,
      monsterRarity: null, effectiveness: null, dropChance: null, tierMin: 15, tierMax: 16, rarity: ['rare'],
      corrupted: 'no', delirious: null, round: false,
    })
    expect(r).toMatch(/^"!/)
    expect(r).toContain('(15|16)')
    expect(r).toContain('"!corrupted"')
    expect(r.length).toBeLessThan(250)
    // La parte de rareza casa con el texto real de la propiedad.
    const iir = r.match(/"([^"]*rarity: \\+[^"]*)"/)![1]
    expect(new RegExp(iir).test('item rarity: +55%')).toBe(true)
    expect(new RegExp(iir).test('item rarity: +45%')).toBe(false)
  })
  it('tablet, reliquia, vendedor y objetos generan algo con sentido', () => {
    const k = (m: { id: string; lines: string[] }) => m.id + '|' + m.lines.join('\n')
    expect(buildTablet(ES, { want: [k(ES.tablet[0])], wantMode: 'any', types: ['ritual'], rarity: [], minUses: 3 })).toMatch(/us/)
    expect(buildRelic(EN, { prefixes: [k(EN.relic[0])], prefixMode: 'any', suffixes: [], suffixMode: 'any' })).toMatch(/^".+"$/)
    const v = buildVendor(ES, { picked: ['fireRes', 'quality'], movement: 20, rarity: ['rare', 'magic'], classes: ['Boots'], ilvlMin: 70 })
    expect(v).toContain('calidad:')
    expect(v).toContain('botas')
    expect(buildItem(EN, { bases: [EN.bases[0].name], rarity: ['rare'], similar: false })).toContain('rar')
  })
})

describe('vendedor', () => {
  it('términos cortos que casan con el mod', () => {
    for (const d of [EN, ES]) {
      const all = ['quality', 'sockets', 'attackSpeed', 'castSpeed', 'fireRes', 'coldRes', 'lightRes', 'chaosRes', 'spell', 'life']
      const r = buildVendor(d, { picked: all, movement: 25, rarity: [], classes: [] })
      expect(r.length, r).toBeLessThan(200)
      const body = new RegExp(r.slice(1, -1))
      const ms = d.stats['base_movement_velocity_+%']!.replace('#', '30').toLowerCase()
      expect(body.test(ms), `${r} / ${ms}`).toBe(true)
      const cast = d.stats['base_cast_speed_+%']!.replace('#', '12').toLowerCase()
      expect(body.test(cast)).toBe(true)
    }
  })
})
