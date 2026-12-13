import { app } from 'electron'
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { mergeSettings, type Settings } from '../shared/settings'

const file = () => join(app.getPath('userData'), 'settings.json')

let current: Settings | null = null

export function loadSettings(): Settings {
  if (current) return current
  try {
    current = mergeSettings(JSON.parse(readFileSync(file(), 'utf8')))
  } catch {
    current = mergeSettings(undefined)
  }
  return current
}

export function saveSettings(patch: Partial<Settings>): Settings {
  current = mergeSettings({ ...loadSettings(), ...patch })
  const path = file()
  mkdirSync(dirname(path), { recursive: true })
  writeSafely(path, JSON.stringify(current, null, 2))
  return current
}

/** Escritura atómica (archivo temporal + renombrar) para no corromper el archivo si la app se cierra a mitad.
 *  En Windows, el antivirus o OneDrive pueden tener abierto el archivo un instante y el renombrado falla
 *  (EPERM/EBUSY): se reintenta y, si sigue fallando, se escribe directamente. Antes el fallo hacía que no se
 *  guardara nada (por ejemplo, que el tutorial ya se había visto). */
function writeSafely(path: string, data: string) {
  try {
    writeFileSync(path + '.tmp', data, 'utf8')
    for (let i = 0; ; i++) {
      try {
        renameSync(path + '.tmp', path)
        return
      } catch (e) {
        if (i >= 4) throw e
        const until = Date.now() + 40
        while (Date.now() < until) {
          /* espera corta antes de reintentar */
        }
      }
    }
  } catch (e) {
    console.warn('No se pudo renombrar settings.json; se escribe directamente', e)
    try {
      writeFileSync(path, data, 'utf8')
    } catch (e2) {
      console.error('No se pudo guardar settings.json', e2)
    }
  }
}
