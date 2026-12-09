import { describe, expect, it } from 'vitest'
import { decodeBuildCode, describeXml, encodeBuildCode, siteDownload } from '../src/main/pob/codes'
import { headlessDeps, parseManifest, wantedFile } from '../src/main/pob/engine'
import { formatPob } from '../src/shared/pob'

const XML = '<PathOfBuilding2><Build level="85" className="Ranger" ascendClassName="Deadeye" /></PathOfBuilding2>'

describe('códigos de PoB', () => {
  it('ida y vuelta', () => {
    const code = encodeBuildCode(XML)
    expect(code).not.toMatch(/[+/]/)
    expect(decodeBuildCode(code)).toBe(XML)
    expect(decodeBuildCode(`  ${code.slice(0, 20)}\n${code.slice(20)}  `)).toBe(XML)
  })
  it('errores legibles', () => {
    expect(() => decodeBuildCode('hola que tal')).toThrow(/código de Path of Building/)
    expect(() => decodeBuildCode('AAAA')).toThrow()
  })
  it('nombre corto', () => {
    expect(describeXml(XML)).toBe('Deadeye · nv 85')
  })
})

describe('enlaces de webs de builds', () => {
  it.each([
    ['https://pobb.in/abc123', 'https://pobb.in/pob/abc123'],
    ['https://poe.ninja/poe2/pob/xyz', 'https://poe.ninja/poe2/pob/raw/xyz'],
    ['https://maxroll.gg/poe2/pob/q1w2', 'https://maxroll.gg/poe2/api/pob/q1w2'],
    ['https://poe2db.tw/pob/k9', 'https://poe2db.tw/pob/k9/raw'],
    ['https://pastebin.com/AbC', 'https://pastebin.com/raw/AbC'],
  ])('%s', (link, url) => {
    expect(siteDownload(link)?.url).toBe(url)
  })
  it('un código no es un enlace', () => {
    expect(siteDownload(encodeBuildCode(XML))).toBeNull()
  })
})

describe('arranque sin ventana', () => {
  it('detecta los archivos que carga HeadlessWrapper.lua (PoB2 0.24: _SimpleGraphic.def.lua)', () => {
    const w = ['-- comentario', 'dofile("_SimpleGraphic.def.lua")', 'function x() end', 'dofile( "Launch.lua" )', 'dofile("../fuera.lua")'].join('\n')
    expect(headlessDeps(w)).toEqual(['_SimpleGraphic.def.lua', 'Launch.lua'])
  })
})

describe('manifest del motor', () => {
  const xml = `<PoBVersion><Version number="0.23.1" />
    <Source part="program" url="https://raw.githubusercontent.com/x/{branch}/src/" />
    <Source part="runtime" platform="win32" url="https://raw.githubusercontent.com/x/{branch}/runtime/" />
    <File name="Launch.lua" part="program" sha1="a" />
    <File name="Assets/icon.png" part="program" sha1="b" />
    <File name="TreeData/0_5/tree.lua" part="tree" sha1="c" />
    <File name="TreeData/0_5/bg.dds.zst" part="tree" sha1="d" />
    <File name="lua51.dll" part="runtime" platform="win32" sha1="e" />
    <File name="SimpleGraphic.dll" part="runtime" platform="win32" sha1="f" />
    <File name="lua/dkjson.lua" part="runtime" platform="win32" sha1="g" />
  </PoBVersion>`
  it('solo lógica y datos, sin imágenes ni gráficos', () => {
    const m = parseManifest(xml)
    expect(m.version).toBe('0.23.1')
    expect(m.sources.runtime).toContain('{branch}/runtime/')
    expect(m.files.filter(wantedFile).map((f) => f.name)).toEqual(['Launch.lua', 'TreeData/0_5/tree.lua', 'lua51.dll', 'lua/dkjson.lua'])
  })
})

describe('formato de stats', () => {
  it('como PoB', () => {
    expect(formatPob(1509.43, '.1f')).toBe('1509,4')
    expect(formatPob(-30, 'd%%')).toBe('-30%')
    expect(formatPob(2.3, 'd%%', true)).toBe('230%')
    expect(formatPob(42, 'd', false, true)).toBe('+42')
  })
})
