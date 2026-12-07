// Textos del proceso principal (bandeja, avisos, errores) en el idioma de la app: los mismos de la ventana
// (el texto fuente en español y locales/en.json para el inglés).
import EN from '../renderer/src/locales/en.json'
import { fillParams, setTranslator } from '../shared/i18n'
import { loadSettings } from './settingsStore'

const en = EN as Record<string, string>

setTranslator((s, p) => fillParams(loadSettings().locale === 'es' ? s : (en[s] ?? s), p))
