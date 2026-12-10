// Registro de módulos: añadir una herramienta nueva = añadir una entrada aquí.
import { computed, h, markRaw, ref, watch, type Component, type FunctionalComponent } from 'vue'
import { tr } from '../../shared/i18n'
// Iconos: arte oficial de Path of Exile 2 (interfaz del juego y objetos), uno por herramienta.
import homeArt from './assets/icons/home.png' // Icono de ciudad del mapa del mundo (AreaNodeTown), recortado sin el marco
import priceArt from './assets/icons/price.png' // Exalted Orb
import levelingArt from './assets/icons/leveling.png' // "+" de punto de pasiva al subir de nivel
import layoutsArt from './assets/icons/layouts.png' // Icono de misión
import regexArt from './assets/icons/regex.png' // Lupa de búsqueda de la interfaz (Common/4K/IconSearch)
import craftArt from './assets/icons/craft.png' // Martillo de artesano (Mobile/NPC/Icons/Craft), en el tono de los demás iconos
import economyArt from './assets/icons/economy.png' // Bolsa del comerciante del atlas (AtlasIconContentTrader), sin el marco
import helpArt from './assets/icons/help.png' // Interrogación dibujada en el tono y degradado de los demás iconos
import marketArt from './assets/icons/market.png' // Gráfica de barras con tendencia, dibujada en el tono y degradado de los demás iconos
import settingsArt from './assets/icons/settings.png' // Rueda de opciones
import pobArt from './assets/icons/pob.png' // Pantalla de personaje (FourIconCharacterScreen)
import type { PanelId, Settings } from '../../shared/settings'
import type { GameInfo } from '../../shared/games'
import { game, mode, state } from './store'
import HomePanel from './panels/HomePanel.vue'
import PricePanel from './panels/PricePanel.vue'
import LevelingPanel from './panels/LevelingPanel.vue'
import RegexPanel from './panels/RegexPanel.vue'
import SettingsPanel from './panels/SettingsPanel.vue'
import PobPanel from './panels/PobPanel.vue'
import CraftPanel from './panels/CraftPanel.vue'
import EconomyPanel from './panels/EconomyPanel.vue'
import MarketPanel from './panels/MarketPanel.vue'
import HelpPanel from './panels/HelpPanel.vue'

export interface ModuleDef {
  id: PanelId
  label: string
  desc: string
  icon: Component
  component: Component
  hotkey?: keyof Settings['hotkeys']
  /** No cabe en el panel estrecho de la derecha: encima del juego solo sale con la ventana completa en el centro. */
  windowOnly?: boolean
  /** Solo en la ventana principal, nunca encima del juego. */
  desktopOnly?: boolean
  /** Solo si el juego activo lo soporta. */
  feature?: keyof GameInfo['features']
  /** No aparece como tarjeta en Inicio. */
  hideOnHome?: boolean
  /** No aparece en el menú: solo se abre con su atajo (p. ej. precios, encima del juego). */
  hidden?: boolean
  /** Sección del menú que se ilumina cuando este panel está abierto. */
  parent?: PanelId
}

const art = (src: string): Component => {
  const c: FunctionalComponent = () => h('img', { src, class: 'game-icon', alt: '', draggable: false })
  return markRaw(c)
}
const House = art(homeArt), Coins = art(priceArt), Route = art(levelingArt), Map = art(layoutsArt)
const Regex = art(regexArt), SettingsIcon = art(settingsArt), Pob = art(pobArt), Craft = art(craftArt), Economy = art(economyArt)
const Market = art(marketArt), Help = art(helpArt)

const all: ModuleDef[] = [
  { id: 'home', label: tr('Inicio'), desc: '', icon: House, component: HomePanel, hotkey: 'home', hideOnHome: true },
  { id: 'price', label: tr('Precios'), desc: tr('Precio de un objeto con la API oficial de trade. Moneda con el mercado de intercambio.'), icon: Coins, component: PricePanel, hotkey: 'priceCheck', hidden: true },
  { id: 'leveling', label: tr('Leveo'), desc: tr('Guía de campaña encima del juego que avanza sola al cambiar de zona, con los layouts de cada zona.'), icon: Route, component: LevelingPanel, hotkey: 'leveling', feature: 'leveling' },
  { id: 'layouts', label: 'Layouts', desc: tr('Esquemas de cada zona para orientarte con el minimapa.'), icon: Map, component: LevelingPanel, hotkey: 'layouts', feature: 'layouts', hidden: true, parent: 'leveling' },
  { id: 'pob', label: 'Builds', desc: tr('Path of Building: tu build editable con diagnóstico de lo que falla, comparación con la guía y prueba de objetos copiados del juego.'), icon: Pob, component: PobPanel, hotkey: 'pob', feature: 'pob' },
  { id: 'craft', label: tr('Crafteo'), desc: tr('Simulador de crafteo: orbes, augurios, esencias y profanación con los mods y tiers reales, y probabilidad de sacar lo que buscas.'), icon: Craft, component: CraftPanel, feature: 'pob' },
  { id: 'market', label: tr('Economía'), desc: tr('Precios de poe.ninja de todo el mercado: moneda, augurios, esencias, runas, únicos… con su evolución de 7 días.'), icon: Market, component: MarketPanel, feature: 'pob', windowOnly: true },
  { id: 'economy', label: 'Balance', desc: tr('Valor de lo que tienes en pestañas públicas, con poe.ninja y objetos parecidos en trade, e historial de ganancias.'), icon: Economy, component: EconomyPanel, feature: 'pob', windowOnly: true },
  { id: 'regex', label: 'Regex', desc: tr('Generador de regex para el alijo y presets con atajo propio.'), icon: Regex, component: RegexPanel, hotkey: 'regex' },
  { id: 'help', label: tr('Ayuda'), desc: tr('Preguntas frecuentes y el tutorial.'), icon: Help, component: HelpPanel, windowOnly: true, desktopOnly: true, hideOnHome: true },
  { id: 'settings', label: tr('Ajustes'), desc: tr('Atajos, liga, Client.txt y apariencia.'), icon: SettingsIcon, component: SettingsPanel, hideOnHome: true },
]
all.forEach((m) => {
  m.icon = markRaw(m.icon)
  m.component = markRaw(m.component)
})

/** Módulos disponibles para el juego activo. */
export const modules = computed(() => all.filter((m) => !m.feature || game.value.features[m.feature]))

/** Encima del juego: ventana completa en el centro (como la principal) o panel estrecho a la derecha. */
export const overlayCentered = computed(() => mode === 'overlay' && state.settings?.overlayLayout === 'center')

/** Módulos que se pueden abrir en esta ventana. */
export const availableModules = computed(() =>
  modules.value.filter((m) => mode === 'window' || (!m.desktopOnly && (!m.windowOnly || overlayCentered.value))),
)

/** Módulos que salen en el menú lateral y en Inicio. */
export const menuModules = computed(() => availableModules.value.filter((m) => !m.hidden))

/** Tutorial abierto (se abre solo la primera vez y desde Ayuda). */
export const tutorialOpen = ref(false)

/** Panel abierto (lo comparten la barra lateral, Inicio y el overlay). Se recuerda mientras la ventana está
 *  abierta, para que al recargarla (por ejemplo, al cambiar de idioma) se quede en el mismo sitio. */
const PANEL_KEY = 'poe-companion.panel'
export const activePanel = ref<PanelId>((sessionStorage.getItem(PANEL_KEY) as PanelId | null) ?? 'home')
watch(activePanel, (p) => sessionStorage.setItem(PANEL_KEY, p))

/** "CommandOrControl+Shift+X" -> "Ctrl+Shift+X" */
export const prettyKey = (accel?: string) => (accel ?? '').replace(/CommandOrControl|CmdOrCtrl/g, 'Ctrl')
