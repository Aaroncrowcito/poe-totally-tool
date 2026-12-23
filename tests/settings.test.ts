import { describe, expect, it } from 'vitest'
import { chatLine, mergeSettings } from '../src/shared/settings'

describe('ajustes', () => {
  it('la guía encima del juego empieza desactivada', () => {
    expect(mergeSettings(undefined).guideOverlay).toBe(false)
  })
  it('los ajustes de antes (guideBox activada por defecto) pasan a desactivada', () => {
    const s = mergeSettings({ guideBox: true } as never)
    expect(s.guideOverlay).toBe(false)
    expect('guideBox' in s).toBe(false)
  })
  it('si se activa, se queda activada', () => {
    expect(mergeSettings({ guideOverlay: true }).guideOverlay).toBe(true)
  })
  it('F2 abre Inicio; quien tenía F2 en Leveo pasa a tenerlo en Inicio', () => {
    expect(mergeSettings(undefined).hotkeys.home).toBe('F2')
    const old = mergeSettings({ hotkeys: { leveling: 'F2' } } as never).hotkeys
    expect(old.home).toBe('F2')
    expect(old.leveling).toBe('')
  })
  it('si F2 ya lo usa otro atajo, Inicio se queda sin atajo', () => {
    const h = mergeSettings({ hotkeys: { leveling: 'F5', regex: 'F2' } } as never).hotkeys
    expect(h.home).toBe('')
    expect(h.leveling).toBe('F5')
  })
  it('un atajo de Inicio ya guardado se respeta', () => {
    expect(mergeSettings({ hotkeys: { home: 'F7', leveling: 'F2' } } as never).hotkeys).toMatchObject({ home: 'F7', leveling: 'F2' })
  })
  it('el overlay empieza a la derecha', () => {
    expect(mergeSettings(undefined).overlayLayout).toBe('side')
    expect(mergeSettings({ overlayLayout: 'center' }).overlayLayout).toBe('center')
  })
  it('F5 va al hideout por defecto', () => {
    const cmds = mergeSettings(undefined).chatCommands
    expect(cmds.find((c) => c.id === 'hideout')).toMatchObject({ command: '/hideout', hotkey: 'F5' })
  })
  it('si F5 ya lo usa otro atajo, el hideout se queda sin tecla', () => {
    const cmds = mergeSettings({ hotkeys: { leveling: 'F5' } } as never).chatCommands
    expect(cmds.find((c) => c.id === 'hideout')?.hotkey).toBe('')
  })
  it('los comandos guardados se respetan (también si se borraron todos)', () => {
    const mine = [{ id: 'x', label: 'Kingsmarch', command: '/kingsmarch', hotkey: 'F6' }]
    expect(mergeSettings({ chatCommands: mine }).chatCommands).toEqual(mine)
    expect(mergeSettings({ chatCommands: [] }).chatCommands).toEqual([])
  })
  it('la línea de chat lleva la barra y una sola línea', () => {
    expect(chatLine('hideout')).toBe('/hideout')
    expect(chatLine('  /exit ')).toBe('/exit')
    expect(chatLine('@amigo hola')).toBe('@amigo hola')
    expect(chatLine('/hideout\n/exit')).toBe('/hideout /exit')
    expect(chatLine('   ')).toBe('')
  })
})
