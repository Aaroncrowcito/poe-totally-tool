// Idiomas de la app: inglés (por defecto) y español.
//  - t('texto'): textos propios de la app. El texto fuente está en español y locales/en.json da el inglés.
//    Los términos del juego que salen en ellos usan el texto oficial del juego en cada idioma.
//  - gn('Divine Orb') / gm('+50 to maximum Life'): nombres y mods del juego. Llegan en inglés (Path of
//    Building, trade, poe.ninja) y en español se cambian por el texto oficial del juego, sacado de sus archivos
//    (scripts/gen-i18n-data.mjs). Nunca se traducen a mano: si no está en el diccionario, se queda en inglés.
import { computed, ref, shallowRef, watch } from 'vue'
import EN from './locales/en.json'
import type { Locale } from '../../shared/settings'
import { fillParams, setNamer, setTranslator, type I18nParams } from '../../shared/i18n'
import { buildModIndex, plainText, translateMod, type GameDict, type ModExtras, type ModIndex } from '../../shared/gameText'

export type { Locale }
export const LOCALES: { id: Locale; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Español' },
]

// El idioma se lee al cargar (antes que el resto de módulos, que crean algunos textos una sola vez): por eso
// se guarda también aquí, y al cambiarlo la ventana se recarga.
const LS = 'poe-companion.locale'
const initial: Locale = localStorage.getItem(LS) === 'es' ? 'es' : 'en'
const current = ref<Locale>(initial)
export const locale = computed<Locale>(() => current.value)

/** Sigue el idioma de los ajustes (lo comparten la ventana y el overlay): si cambia, se recarga. */
export function syncLocale(get: () => Locale | undefined) {
  watch(
    get,
    (l) => {
      if (!l || l === current.value) return
      localStorage.setItem(LS, l)
      location.reload()
    },
    { immediate: true },
  )
}

const en = EN as Record<string, string>

/** Texto de la app en el idioma elegido. */
export function t(src: string, params?: I18nParams): string {
  return fillParams(current.value === 'es' ? src : (en[src] ?? src), params)
}
setTranslator(t)

// ---------------------------------------------------------------- contenido del juego
const dict = shallowRef<GameDict | null>(null)
let modIndex: ModIndex = new Map()
let modExtras: ModExtras = {}

async function loadDict() {
  if (dict.value) return
  const d = (await import('../../shared/data/i18n/es-game.json')).default as unknown as GameDict
  modIndex = buildModIndex(d)
  const c = (id: string) => d.client[id]
  modExtras = {
    prefixes: c('ItemDisplayShamanOnly') ? [[c('ItemDisplayShamanOnly')[0], c('ItemDisplayShamanOnly')[1]]] : [],
    grantedSkill: c('ItemDisplayGrantedSkill')?.[1],
  }
  dict.value = d
}
watch(locale, (l) => l === 'es' && loadDict(), { immediate: true })

/** Nombre del juego (objeto, único, gema, pasiva, zona, clase…) en el idioma elegido. */
export function gn(name: string | undefined | null): string {
  if (!name) return ''
  if (locale.value !== 'es' || !dict.value) return name
  return dict.value.names[name] ?? name
}

setNamer(gn)

/** Línea de mod del juego en el idioma elegido, con los mismos números. */
export function gm(line: string | undefined | null): string {
  if (!line) return ''
  if (locale.value !== 'es' || !dict.value) return plainText(line)
  return translateMod(line, modIndex, dict.value.names, modExtras)
}

/** Texto de la interfaz del juego por su Id (ClientStrings), en el idioma elegido. */
export function gc(id: string, fallback = ''): string {
  const d = dict.value?.client[id]
  if (!d) return fallback
  return locale.value === 'es' ? d[1] : d[0]
}

/** ¿Ya está cargado el diccionario del juego? (para recalcular lo que dependa de él). */
export const gameDictReady = computed(() => locale.value !== 'es' || !!dict.value)
