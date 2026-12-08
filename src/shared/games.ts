// Juegos soportados. Todo lo que cambia entre PoE1 y PoE2 (API de trade, ventana,
// Client.txt, webs de referencia y módulos disponibles) se describe aquí.

export type GameId = 'poe1' | 'poe2'

export interface GameInfo {
  id: GameId
  name: string
  short: string
  /** Título de la ventana del juego (para engancharse a ella). */
  windowTitle: string
  /** Carpeta de instalación (para buscar logs\Client.txt). */
  installDirs: string[]
  trade: {
    /** Ruta de la API: /api/<api> */
    api: 'trade' | 'trade2'
    /** Segmento de realm en las rutas de búsqueda ('' en PoE1 PC). */
    realmPath: string
    /** Valor del parámetro realm en fetch y en la lista de ligas. */
    realm: string
  }
  links: {
    wiki: (q: string) => string
    db: (q: string) => string
    wikiName: string
    dbName: string
    trade: string
    ninja: string
    tree: string
  }
  /** Módulos que solo existen en este juego. */
  features: { leveling: boolean; layouts: boolean; pob: boolean }
}

const enc = encodeURIComponent

export const GAMES: Record<GameId, GameInfo> = {
  poe2: {
    id: 'poe2',
    name: 'Path of Exile 2',
    short: 'PoE2',
    windowTitle: 'Path of Exile 2',
    installDirs: ['Path of Exile 2', 'PathOfExile2'],
    trade: { api: 'trade2', realmPath: 'poe2/', realm: 'poe2' },
    links: {
      wiki: (q) => `https://www.poe2wiki.net/index.php?search=${enc(q)}`,
      db: (q) => `https://poe2db.tw/us/search?q=${enc(q)}`,
      wikiName: 'PoE2 Wiki',
      dbName: 'poe2db',
      trade: 'https://www.pathofexile.com/trade2',
      ninja: 'https://poe.ninja/poe2',
      tree: 'https://www.pathofexile.com/passive-skill-tree/poe2',
    },
    features: { leveling: true, layouts: true, pob: true },
  },
  poe1: {
    id: 'poe1',
    name: 'Path of Exile',
    short: 'PoE1',
    windowTitle: 'Path of Exile',
    installDirs: ['Path of Exile', 'PathOfExile'],
    trade: { api: 'trade', realmPath: '', realm: 'pc' },
    links: {
      wiki: (q) => `https://www.poewiki.net/index.php?search=${enc(q)}`,
      db: (q) => `https://poedb.tw/us/search?q=${enc(q)}`,
      wikiName: 'PoE Wiki',
      dbName: 'poedb',
      trade: 'https://www.pathofexile.com/trade',
      ninja: 'https://poe.ninja',
      tree: 'https://www.pathofexile.com/passive-skill-tree',
    },
    // La guía y los layouts de PoE1 llegarán más adelante.
    features: { leveling: false, layouts: false, pob: false },
  },
}

export const GAME_IDS = Object.keys(GAMES) as GameId[]

export const gameInfo = (id: GameId | null | undefined): GameInfo => GAMES[id ?? 'poe2'] ?? GAMES.poe2

/** Carpetas donde suele estar instalado Steam en cada disco (para leer sus bibliotecas). */
export const STEAM_DIRS = ['Program Files (x86)\\Steam', 'Program Files\\Steam', 'Steam', 'Games\\Steam', 'Juegos\\Steam']

/** Carpetas habituales, en cada disco, que contienen la carpeta del juego. */
const INSTALL_BASES = [
  ...STEAM_DIRS.map((s) => `${s}\\steamapps\\common`),
  'SteamLibrary\\steamapps\\common',
  'Program Files (x86)\\Grinding Gear Games',
  'Program Files\\Grinding Gear Games',
  'Grinding Gear Games',
  'Program Files\\Epic Games',
  'Program Files (x86)\\Epic Games',
  'Epic Games',
  'Games',
  'Juegos',
  '',
]

/**
 * Rutas posibles de Client.txt en Windows para un juego, en todos los discos que se pasen ("C:", "D:"…) y en las
 * carpetas "steamapps\common" de las bibliotecas de Steam (que pueden estar en cualquier sitio).
 */
export function clientLogCandidates(id: GameId, drives = ['C:', 'D:', 'E:', 'F:'], steamCommon: string[] = []): string[] {
  const dirs = GAMES[id].installDirs
  const parents = [...steamCommon, ...drives.flatMap((r) => INSTALL_BASES.map((b) => (b ? `${r}\\${b}` : r)))]
  return [...new Set(parents.flatMap((p) => dirs.map((d) => `${p}\\${d}\\logs\\Client.txt`)))]
}

/** Carpetas de las bibliotecas de Steam que lista steamapps\libraryfolders.vdf ("path" "D:\\SteamLibrary"). */
export function steamLibraries(vdf: string): string[] {
  return [...vdf.matchAll(/"path"\s+"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\\\/g, '\\'))
}
