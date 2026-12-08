import { describe, expect, it } from 'vitest'
import { clientLogCandidates, steamLibraries } from '../src/shared/games'

describe('búsqueda de Client.txt', () => {
  it('busca en todos los discos que se le pasen', () => {
    const c = clientLogCandidates('poe2', ['C:', 'G:'])
    expect(c).toContain('C:\\Program Files (x86)\\Steam\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt')
    expect(c).toContain('G:\\SteamLibrary\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt')
    expect(c).toContain('G:\\Games\\Path of Exile 2\\logs\\Client.txt')
    expect(c).toContain('G:\\Path of Exile 2\\logs\\Client.txt')
    expect(c.some((p) => p.startsWith('D:'))).toBe(false)
  })

  it('incluye las bibliotecas de Steam, estén donde estén', () => {
    const c = clientLogCandidates('poe2', [], ['X:\\Mis juegos\\Steam\\steamapps\\common'])
    expect(c).toEqual([
      'X:\\Mis juegos\\Steam\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt',
      'X:\\Mis juegos\\Steam\\steamapps\\common\\PathOfExile2\\logs\\Client.txt',
    ])
  })

  it('lee las bibliotecas de libraryfolders.vdf', () => {
    const vdf = `"libraryfolders"
{
\t"0"
\t{
\t\t"path"\t\t"C:\\\\Program Files (x86)\\\\Steam"
\t\t"label"\t\t""
\t}
\t"1"
\t{
\t\t"path"\t\t"D:\\\\Juegos\\\\SteamLibrary"
\t}
}`
    expect(steamLibraries(vdf)).toEqual(['C:\\Program Files (x86)\\Steam', 'D:\\Juegos\\SteamLibrary'])
  })
})
