import { app } from 'electron'
import { join } from 'node:path'
import { mergeSettings, type Settings } from '../shared/settings'
import { readSettingsFile, writeSettingsFile } from './settingsFile'

const file = () => join(app.getPath('userData'), 'settings.json')

let current: Settings | null = null

export function loadSettings(): Settings {
  if (current) return current
  current = mergeSettings(readSettingsFile(file()))
  return current
}

export function saveSettings(patch: Partial<Settings>): Settings {
  current = mergeSettings({ ...loadSettings(), ...patch })
  writeSettingsFile(file(), JSON.stringify(current, null, 2))
  return current
}
