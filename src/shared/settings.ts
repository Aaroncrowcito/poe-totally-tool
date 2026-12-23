import type { RawGuide } from './guide'
import { initialState, type LevelingState } from './leveling'
import { defaultSpeedrun } from './speedrun'
import { GAMES, type GameId } from './games'
import { tr } from './i18n'

/** Identificadores de los módulos/paneles del overlay. */
export type PanelId = 'home' | 'price' | 'leveling' | 'layouts' | 'regex' | 'pob' | 'craft' | 'economy' | 'market' | 'help' | 'settings'

export interface RegexPreset {
  id: string
  name: string
  regex: string
  /** Atajo opcional que pega el regex en la búsqueda del stash. */
  hotkey?: string
}

/** Comando de chat con atajo (p. ej. F5 → /hideout). Una tecla = un comando: igual que escribirlo a mano. */
export interface ChatCommand {
  id: string
  /** Nombre que se ve en Ajustes (los de serie se traducen). */
  label: string
  /** Lo que se escribe en el chat, p. ej. "/hideout". */
  command: string
  hotkey: string
}

export const DEFAULT_CHAT_COMMANDS: ChatCommand[] = [
  { id: 'hideout', label: 'Ir al hideout', command: '/hideout', hotkey: 'F5' },
  { id: 'exit', label: 'Volver a la selección de personaje', command: '/exit', hotkey: '' },
]

export interface Settings {
  /** Juego elegido. null = todavía no se ha elegido (se pregunta al abrir la app). */
  game: GameId | null
  /** Ajustes propios de cada juego mientras no es el activo (ver switchGame). */
  byGame: Partial<Record<GameId, Partial<GameFields>>>
  league: string
  /** Título de la ventana del juego al que se engancha el overlay. */
  windowTitle: string
  clientLogPath: string
  hotkeys: {
    toggleOverlay: string
    /** Inicio: el menú con todas las herramientas. */
    home: string
    priceCheck: string
    leveling: string
    layouts: string
    guidePrev: string
    guideNext: string
    regex: string
    pob: string
    pobCompare: string
    /** Precios en pantalla de la lista de recompensas (Expedición). */
    rewardPrices: string
  }
  regexPresets: RegexPreset[]
  /** Comandos de chat con atajo (comunes a los dos juegos). */
  chatCommands: ChatCommand[]
  /** Guía importada por el usuario (formato Exile UI). null = guía incluida. */
  customGuide: RawGuide | null
  leveling: LevelingState
  /** Caja compacta de la guía encima del juego. */
  /** Precios de la lista de recompensas siempre que salga en pantalla (si no, solo al pulsar el atajo). */
  rewardPricesAuto: boolean
  /** Moneda en la que se muestran los precios de la lista de recompensas (pasa a divinas si vale más de una). */
  rewardCurrency: RewardCurrency
  /** Overlay encima del juego: panel a la derecha o ventana completa en el centro. */
  overlayLayout: 'side' | 'center'
  /** Guía de leveo encima del juego. Desactivada por defecto: se activa desde Leveo, la bandeja o Ajustes. */
  guideOverlay: boolean
  /** Punto de anclaje de la caja: centro de su borde inferior (% de la pantalla). La caja crece hacia arriba. */
  guideBoxAnchor: { x: number; y: number }
  guideBoxScale: number
  /** Cronómetro de speedrun encima del juego: esquina inferior izquierda en % de la ventana, y tamaño. */
  speedrunTimerAnchor: { x: number; y: number }
  speedrunTimerScale: number
  /** Fuente de la interfaz. */
  font: FontId
  /** Imagen de portada elegida por el usuario para cada juego (ruta local en la carpeta de la app). */
  covers: Partial<Record<GameId, string>>
  /** Tema (fondo) elegido para cada juego; 'none' = sin fondo. */
  themes: Partial<Record<GameId, string>>
  /** Cuánto se oscurece el fondo (0 = nada, 1 = negro). */
  bgDim: number
  /** Ya se vio (o se saltó) el tutorial de la primera vez. */
  tutorialDone: boolean
  /** Idioma de la app (y del contenido del juego, con los textos oficiales del juego). */
  locale: Locale
}

export type Locale = 'en' | 'es'

export type FontId = 'fontin' | 'fontin-sc' | 'alegreya-sans' | 'crimson' | 'system'
export const FONTS: Record<FontId, { label: string; css: string }> = {
  fontin: { label: tr('Fontin (oficial de Path of Exile)'), css: "'Fontin', 'Alegreya Sans', 'Segoe UI', sans-serif" },
  'fontin-sc': { label: 'Fontin SmallCaps (oficial, versalitas)', css: "'Fontin SmallCaps', 'Fontin', sans-serif" },
  'alegreya-sans': { label: 'Alegreya Sans', css: "'Alegreya Sans', 'Segoe UI', sans-serif" },
  crimson: { label: 'Crimson Pro (serif)', css: "'Crimson Pro', Georgia, serif" },
  system: { label: 'Segoe UI (sistema)', css: "'Segoe UI', system-ui, sans-serif" },
}
/** Encima de la barra de experiencia, centrada. */
export const DEFAULT_GUIDE_ANCHOR = { x: 50, y: 95.5 }
/** Encima del cinturón de frascos, a la derecha del orbe de vida. */
export const DEFAULT_TIMER_ANCHOR = { x: 12.5, y: 85 }

export const DEFAULT_SETTINGS: Settings = {
  game: null,
  byGame: {},
  league: '',
  windowTitle: 'Path of Exile 2',
  clientLogPath: '',
  hotkeys: {
    toggleOverlay: 'Shift+Space',
    home: 'F2',
    priceCheck: 'CommandOrControl+D',
    leveling: '',
    layouts: 'F3',
    guidePrev: 'CommandOrControl+F1',
    guideNext: 'CommandOrControl+F2',
    regex: 'CommandOrControl+Shift+R',
    pob: 'CommandOrControl+Shift+B',
    pobCompare: 'CommandOrControl+Shift+D',
    rewardPrices: 'CommandOrControl+Shift+E',
  },
  regexPresets: [],
  chatCommands: DEFAULT_CHAT_COMMANDS.map((c) => ({ ...c })),
  customGuide: null,
  leveling: initialState(),
  guideOverlay: false,
  overlayLayout: 'side',
  rewardPricesAuto: false,
  rewardCurrency: 'chaos',
  guideBoxAnchor: { ...DEFAULT_GUIDE_ANCHOR },
  guideBoxScale: 1,
  speedrunTimerAnchor: { ...DEFAULT_TIMER_ANCHOR },
  speedrunTimerScale: 1.3,
  font: 'fontin-sc',
  covers: {},
  themes: {},
  bgDim: 0.55,
  tutorialDone: false,
  locale: 'en',
}

export type RewardCurrency = 'chaos' | 'exalted'

export function mergeSettings(saved: Partial<Settings> & Record<string, any> | undefined): Settings {
  const s: Settings = {
    ...DEFAULT_SETTINGS,
    ...saved,
    hotkeys: { ...DEFAULT_SETTINGS.hotkeys, ...(saved?.hotkeys ?? {}) },
  }
  // Hasta la 0.1.4, F2 abría Leveo: ahora abre Inicio (Leveo se queda sin atajo, se puede poner en Ajustes).
  if (saved?.hotkeys && !('home' in saved.hotkeys)) {
    if (s.hotkeys.leveling === 'F2') s.hotkeys.leveling = ''
    const taken = Object.entries(s.hotkeys).some(([k, v]) => k !== 'home' && v === 'F2')
    s.hotkeys.home = taken ? '' : 'F2'
  }
  s.chatCommands = normalizeChatCommands(saved?.chatCommands, s.hotkeys)
  // Migración desde la primera versión (guía por nombres de zona).
  if (!s.leveling || typeof (s.leveling as any).page !== 'number') s.leveling = initialState()
  s.leveling = withSpeedrun(s.leveling)
  delete (s as any).guide
  if (s.rewardCurrency !== 'chaos' && s.rewardCurrency !== 'exalted') s.rewardCurrency = DEFAULT_SETTINGS.rewardCurrency
  delete (s as any).levelingMiniBar
  delete (s as any).guideBoxPos // antes era la esquina superior izquierda
  // Hasta la 0.1.3 la guía salía encima del juego por defecto (guideBox): ahora empieza desactivada.
  delete (s as any).guideBox
  // Notas y Buscar se quitaron en la 0.3.
  delete (s as any).notes
  delete (s.hotkeys as any).notes
  delete (s.hotkeys as any).lookup
  for (const g of Object.values(s.byGame ?? {})) delete (g as any)?.notes
  // 'alegreya' y 'fontin' eran las opciones anteriores: pasan a la fuente oficial.
  if (!(s.font in FONTS)) s.font = 'fontin-sc'
  if (s.locale !== 'en' && s.locale !== 'es') s.locale = 'en'
  if (s.overlayLayout !== 'center') s.overlayLayout = 'side'
  // Alt+F1/Alt+F2 (los de antes de la 0.8.2) los usa el overlay de NVIDIA: pasan a Ctrl+F1/Ctrl+F2.
  if (s.hotkeys.guidePrev === 'Alt+F1') s.hotkeys.guidePrev = 'CommandOrControl+F1'
  if (s.hotkeys.guideNext === 'Alt+F2') s.hotkeys.guideNext = 'CommandOrControl+F2'
  return s
}

/**
 * Comandos de chat guardados, o los de serie si no hay (versiones anteriores a la 0.2.0).
 * Los de serie no se quedan con una tecla que ya use otro atajo de la app.
 */
export function normalizeChatCommands(saved: unknown, hotkeys: Settings['hotkeys']): ChatCommand[] {
  if (Array.isArray(saved)) {
    return saved
      .filter((c) => c && typeof c.command === 'string')
      .map((c, i) => ({
        id: typeof c.id === 'string' && c.id ? c.id : `cmd-${i}`,
        label: typeof c.label === 'string' ? c.label : '',
        command: c.command,
        hotkey: typeof c.hotkey === 'string' ? c.hotkey : '',
      }))
  }
  const taken = new Set(Object.values(hotkeys).filter(Boolean))
  return DEFAULT_CHAT_COMMANDS.map((c) => ({ ...c, hotkey: c.hotkey && taken.has(c.hotkey) ? '' : c.hotkey }))
}

/** Texto listo para el chat: una sola línea y con la barra delante ("hideout" → "/hideout"). */
export function chatLine(command: string): string {
  const line = command.replace(/[\r\n]+/g, ' ').trim()
  if (!line) return ''
  return line.startsWith('/') || line.startsWith('@') || line.startsWith('#') || line.startsWith('%') || line.startsWith('$') ? line : '/' + line
}

// ---------- Ajustes por juego ----------
// Los campos de GAME_KEYS son del juego activo. Al cambiar de juego se guardan en
// byGame[juego anterior] y se cargan los del nuevo, así el resto de la app no cambia.

export const GAME_KEYS = ['league', 'windowTitle', 'clientLogPath', 'leveling', 'customGuide', 'regexPresets'] as const
export type GameFields = Pick<Settings, (typeof GAME_KEYS)[number]>

export function gameDefaults(game: GameId): GameFields {
  return {
    league: '',
    windowTitle: GAMES[game].windowTitle,
    clientLogPath: '',
    leveling: initialState(),
    customGuide: null,
    regexPresets: [],
  }
}

/** Campos del speedrun (0.3) en estados de leveo guardados por versiones anteriores. */
export function withSpeedrun(l: LevelingState): LevelingState {
  return { ...l, splits: l.splits ?? {}, speedrun: { ...defaultSpeedrun(), ...(l.speedrun ?? {}) } }
}

export function switchGame(s: Settings, to: GameId): Settings {
  if (s.game === to) return s
  // Sin juego elegido, los ajustes que ya hubiera eran de PoE2 (versiones anteriores).
  const from: GameId = s.game ?? 'poe2'
  const current = Object.fromEntries(GAME_KEYS.map((k) => [k, s[k]])) as GameFields
  const byGame = { ...s.byGame, [from]: current }
  if (from === to) return { ...s, game: to, byGame: { ...s.byGame } }
  const next = { ...gameDefaults(to), ...(byGame[to] ?? {}) }
  delete byGame[to]
  next.leveling = withSpeedrun(next.leveling)
  return { ...s, ...next, game: to, byGame }
}
