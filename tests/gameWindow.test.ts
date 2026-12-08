import { describe, expect, it } from 'vitest'
import { isGameWindow } from '../src/main/gameWindow'

describe('ventana del juego', () => {
  it('reconoce el juego por su clase o su ejecutable', () => {
    expect(isGameWindow('POEWindowClass', '')).toBe(true)
    expect(isGameWindow('', 'PathOfExileSteam.exe')).toBe(true)
    expect(isGameWindow('', 'PathOfExile_x64Steam.exe')).toBe(true)
    expect(isGameWindow('', 'PathOfExile.exe')).toBe(true)
  })
  it('no confunde otras ventanas con el mismo título', () => {
    // Propiedades del juego en Steam
    expect(isGameWindow('SDL_app', 'steamwebhelper.exe')).toBe(false)
    expect(isGameWindow('Chrome_WidgetWin_1', 'chrome.exe')).toBe(false)
  })
})
