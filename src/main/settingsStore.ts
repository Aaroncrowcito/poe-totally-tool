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
  // Escritura atómica para no corromper el archivo si la app se cierra a mitad.
  writeFileSync(path + '.tmp', JSON.stringify(current, null, 2), 'utf8')
  renameSync(path + '.tmp', path)
  return current
}
