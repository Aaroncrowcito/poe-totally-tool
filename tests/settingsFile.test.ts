import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readSettingsFile, writeSettingsFile } from '../src/main/settingsFile'
import { mergeSettings } from '../src/shared/settings'

let dir: string
let path: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ptt-settings-'))
  path = join(dir, 'settings.json')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const custom = () => mergeSettings({ hotkeys: { priceCheck: 'Alt+D' } } as any)

describe('settings.json', () => {
  it('guarda y vuelve a leer los atajos', () => {
    writeSettingsFile(path, JSON.stringify(custom()))
    expect(mergeSettings(readSettingsFile(path)).hotkeys.priceCheck).toBe('Alt+D')
    expect(existsSync(path + '.bak')).toBe(true)
  })

  it('sin archivo: ajustes por defecto', () => {
    expect(readSettingsFile(path)).toBeUndefined()
  })

  it('archivo roto: se recupera de la copia y el roto se guarda aparte', () => {
    writeSettingsFile(path, JSON.stringify(custom()))
    writeFileSync(path, '{"hotkeys": {"priceCheck": "Alt', 'utf8')
    expect(mergeSettings(readSettingsFile(path)).hotkeys.priceCheck).toBe('Alt+D')
    expect(readdirSync(dir).some((f) => f.startsWith('settings.unreadable-'))).toBe(true)
    expect(readFileSync(join(dir, 'settings.log'), 'utf8')).toContain('No se pudo leer settings.json')
  })

  it('archivo con BOM (editado a mano) se lee igual', () => {
    writeFileSync(path, '﻿' + JSON.stringify(custom()), 'utf8')
    expect(mergeSettings(readSettingsFile(path)).hotkeys.priceCheck).toBe('Alt+D')
  })
})
