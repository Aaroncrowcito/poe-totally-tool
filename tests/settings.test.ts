import { describe, expect, it } from 'vitest'
import { mergeSettings } from '../src/shared/settings'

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
})
