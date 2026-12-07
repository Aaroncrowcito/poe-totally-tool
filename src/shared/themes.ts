// Temas: un fondo con arte de cada juego. Las imágenes están en src/renderer/public/themes/.
import type { GameId } from './games'
import { tr } from './i18n'

export interface Theme {
  id: string
  game: GameId
  name: string
  file: string
  /** background-position del fondo (qué parte se ve si la ventana no es 16:9). */
  position?: string
}

export const THEMES: Theme[] = [
  { id: 'poe1-tower', game: 'poe1', name: tr('Torre carmesí'), file: 'poe1-tower.jpg', position: '20% 30%' },
  { id: 'poe1-map', game: 'poe1', name: tr('Mapa de Wraeclast'), file: 'poe1-map.jpg', position: '50% 20%' },
  { id: 'poe1-duality', game: 'poe1', name: tr('Dualidad'), file: 'poe1-duality.jpg', position: '50% 30%' },
  { id: 'poe2-shade', game: 'poe2', name: tr('El encapuchado'), file: 'poe2-shade.jpg', position: '50% 25%' },
  { id: 'poe2-forest', game: 'poe2', name: tr('Bosque de Wraeclast'), file: 'poe2-forest.jpg', position: '60% 40%' },
  { id: 'poe2-crimson', game: 'poe2', name: tr('Humo carmesí'), file: 'poe2-crimson.jpg' },
  { id: 'poe2-rain', game: 'poe2', name: tr('Noche de lluvia'), file: 'poe2-rain.jpg', position: '80% 50%' },
]

/** Sin imagen de fondo. */
export const NO_THEME = 'none'

export const DEFAULT_THEME: Record<GameId, string> = { poe1: 'poe1-tower', poe2: 'poe2-shade' }

export const themesFor = (game: GameId) => THEMES.filter((t) => t.game === game)

/** Tema elegido para un juego (o el de por defecto). null = sin fondo. */
export function themeFor(game: GameId, chosen?: string): Theme | null {
  if (chosen === NO_THEME) return null
  return THEMES.find((t) => t.id === chosen && t.game === game) ?? THEMES.find((t) => t.id === DEFAULT_THEME[game]) ?? null
}
