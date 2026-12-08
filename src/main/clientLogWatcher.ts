// Sigue logs/Client.txt como un "tail -f": solo lee lo que se añade al final.

import { existsSync, statSync, openSync, readSync, closeSync, watchFile, unwatchFile, readFileSync } from 'node:fs'
import { EventEmitter } from 'node:events'
import { spawnSync } from 'node:child_process'
import { parseLogLine, type LogEvent } from '../shared/clientLog'
import { clientLogCandidates, steamLibraries, STEAM_DIRS, type GameId } from '../shared/games'

/** Discos que existen en este PC ("C:", "D:"…). */
function drives(): string[] {
  const out: string[] = []
  for (let c = 67; c <= 90; c++) {
    const d = String.fromCharCode(c) + ':'
    try {
      if (existsSync(d + '\\')) out.push(d)
    } catch {
      /* disco no disponible */
    }
  }
  return out
}

/** Carpeta de Steam según el registro de Windows (por si está instalado en una ruta propia). */
function steamFromRegistry(): string | null {
  try {
    const r = spawnSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { encoding: 'utf8', timeout: 3000, windowsHide: true })
    const m = /SteamPath\s+REG_SZ\s+(.+)/.exec(r.stdout ?? '')
    return m ? m[1].trim().replace(/\//g, '\\') : null
  } catch {
    return null
  }
}

/** Carpetas "steamapps\common" de todas las bibliotecas de Steam que se encuentren. */
function steamCommonDirs(ds: string[]): string[] {
  // El registro va al final: da la ruta en minúsculas y, si es una ruta habitual, ya está antes bien escrita.
  const steams = [...ds.flatMap((d) => STEAM_DIRS.map((s) => `${d}\\${s}`)), steamFromRegistry()].filter((p): p is string => !!p)
  const libs = new Map<string, string>()
  const add = (l: string) => libs.has(l.toLowerCase()) || libs.set(l.toLowerCase(), l)
  for (const s of steams) {
    const vdf = `${s}\\steamapps\\libraryfolders.vdf`
    if (!existsSync(vdf)) continue
    add(s)
    try {
      for (const l of steamLibraries(readFileSync(vdf, 'utf8'))) add(l)
    } catch {
      /* archivo ilegible: se sigue con lo demás */
    }
  }
  return [...libs.values()].map((l) => `${l}\\steamapps\\common`)
}

/**
 * Busca Client.txt: primero la ruta elegida en Ajustes; si no, en todos los discos y bibliotecas de Steam.
 * Si hay varios (p. ej. una instalación vieja), se usa el que el juego ha escrito más recientemente.
 */
export function findClientLog(game: GameId, preferred?: string): string | null {
  if (preferred && existsSync(preferred)) return preferred
  const ds = drives()
  const seen = new Set<string>()
  const found = clientLogCandidates(game, ds, steamCommonDirs(ds)).filter((p) => {
    const k = p.toLowerCase()
    if (seen.has(k)) return false
    seen.add(k)
    return existsSync(p)
  })
  const mtime = (p: string) => {
    try {
      return statSync(p).mtimeMs
    } catch {
      return 0
    }
  }
  return found.sort((a, b) => mtime(b) - mtime(a))[0] ?? null
}

export class ClientLogWatcher extends EventEmitter<{ event: [LogEvent] }> {
  private path: string | null = null
  private offset = 0
  private partial = ''

  start(path: string) {
    this.stop()
    this.path = path
    // Empezamos al final: no queremos reprocesar el historial entero.
    this.offset = statSync(path).size
    watchFile(path, { interval: 250 }, () => this.readNew())
  }

  stop() {
    if (this.path) unwatchFile(this.path)
    this.path = null
    this.partial = ''
  }

  get currentPath() {
    return this.path
  }

  private readNew() {
    if (!this.path) return
    let size: number
    try {
      size = statSync(this.path).size
    } catch {
      return
    }
    if (size < this.offset) this.offset = 0 // el archivo se ha truncado o rotado
    if (size === this.offset) return

    const length = Math.min(size - this.offset, 1024 * 1024)
    const buf = Buffer.alloc(length)
    const fd = openSync(this.path, 'r')
    try {
      readSync(fd, buf, 0, length, this.offset)
    } finally {
      closeSync(fd)
    }
    this.offset += length

    const text = this.partial + buf.toString('utf8')
    const lines = text.split(/\r?\n/)
    this.partial = lines.pop() ?? ''
    for (const line of lines) {
      const ev = parseLogLine(line)
      if (ev) this.emit('event', ev)
    }
  }
}
