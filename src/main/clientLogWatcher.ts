// Sigue logs/Client.txt como un "tail -f": solo lee lo que se añade al final.

import { existsSync, statSync, openSync, readSync, closeSync, watchFile, unwatchFile } from 'node:fs'
import { EventEmitter } from 'node:events'
import { parseLogLine, type LogEvent } from '../shared/clientLog'
import { clientLogCandidates, type GameId } from '../shared/games'

export function findClientLog(game: GameId, preferred?: string): string | null {
  if (preferred && existsSync(preferred)) return preferred
  return clientLogCandidates(game).find((p) => existsSync(p)) ?? null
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
