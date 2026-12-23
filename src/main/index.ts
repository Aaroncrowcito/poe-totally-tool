import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, Notification, screen, shell, Tray } from 'electron'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { OverlayController, OVERLAY_WINDOW_OPTS } from 'electron-overlay-window'
import './i18n'
import { loadSettings, saveSettings } from './settingsStore'
import { setTradeGame, tradeApi } from './tradeApi'
import { ClientLogWatcher, findClientLog } from './clientLogWatcher'
import { foregroundIsGame } from './gameWindow'
import { copyItemUnderCursor, pasteIntoStashSearch, sendChatCommand } from './gameInput'
import { guideVariantKey, initialState, migrateGuide, nextVisible, onAreaEntered, onZoneLoaded, prevVisible, type LevelingState } from '../shared/leveling'
import { completePages, onAway, onBack, onMenuInput, togglePause, type MenuInput, type SplitMode } from '../shared/speedrun'
import { uIOhook, UiohookKey } from 'uiohook-napi'
import { flattenGuide, type GuidePage } from '../shared/guide'
import { DEFAULT_GUIDE } from '../shared/guideData'
import { chatLine, switchGame, type PanelId, type Settings } from '../shared/settings'
import { gameInfo, GAMES, type GameId } from '../shared/games'
import { PobService } from './pob/pobService'
import { encodeBuildCode } from './pob/codes'
import { ninjaCategories, ninjaOverview, ninjaPrices } from './ninja'
import { readGameScreen, stopOcr } from './screenOcr'
import { buildPriceIndex, findRewardRows, formatReward, matchItem, type PriceIndex, type RewardLabel, type RewardPayload } from '../shared/rewardPrices'
import { applyUpdate, checkNow, startUpdater, updateStatus } from './updater'
import type { PobEditOp, PobKpi } from '../shared/pob'
import { tr } from '../shared/i18n'
import * as plans from './buildPlans'
import { TRAY_16, TRAY_32 } from './trayIcon'

// Misma carpeta de ajustes en desarrollo y en el ejecutable instalado.
app.setPath('userData', join(app.getPath('appData'), 'poe2-companion'))

const STANDALONE = process.argv.includes('--standalone') || process.env.POE2C_STANDALONE === '1'

let overlayWin: BrowserWindow | null = null
let desktopWin: BrowserWindow | null = null
let tray: Tray | null = null
let overlayActive = false
let gameFocused = false
let lastPanel: PanelId = 'home'
let attachedTitle = ''
let gameAttached = false
let quitting = false
const logWatcher = new ClientLogWatcher()
const pob = new PobService(app.getPath('userData'), (s) => broadcast('pob:status', s))
plans.initBuildPlans((c, p) => broadcast(c, p))

// ---------- Ventanas ----------

function loadRenderer(win: BrowserWindow, mode: 'overlay' | 'window') {
  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(`${process.env.ELECTRON_RENDERER_URL}?mode=${mode}`)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'), { query: { mode } })
  }
}

const webPreferences = {
  preload: join(__dirname, '../preload/index.js'),
  sandbox: false,
  contextIsolation: true,
  nodeIntegration: false,
}

/** La librería del overlay se ha enganchado a una ventana que no es el juego (mismo título). */
let onForeignWindow = false
function hideOnForeignWindow() {
  gameFocused = false
  ;(OverlayController as unknown as { targetHasFocus: boolean }).targetHasFocus = false
  if (alive(overlayWin) && !overlayActive) overlayWin!.hide()
  syncShortcuts()
}

function createOverlayWindow() {
  const s = loadSettings()
  overlayWin = new BrowserWindow({
    ...OVERLAY_WINDOW_OPTS,
    webPreferences,
  })
  overlayWin.setIgnoreMouseEvents(true, { forward: true })
  loadRenderer(overlayWin, 'overlay')

  OverlayController.events.on('attach', () => {
    // Otra ventana con el mismo título (p. ej. Propiedades del juego en Steam): no es el juego.
    if (!foregroundIsGame()) {
      onForeignWindow = true
      hideOnForeignWindow()
      return
    }
    onForeignWindow = false
    gameAttached = true
    broadcast('game:status', { attached: true })
    boxInteractive = false // la librería acaba de poner "ignorar ratón": se reevalúa
  })
  OverlayController.events.on('detach', () => {
    // Se ha cerrado la otra ventana, no el juego: no cuenta como salir del juego.
    if (onForeignWindow) {
      onForeignWindow = false
      return
    }
    gameAttached = false
    gameFocused = false
    // Juego cerrado: el cronómetro del speedrun se para.
    const l = loadSettings().leveling
    const away = onAway(l)
    if (away !== l) updateLeveling(away, true)
    broadcast('game:status', { attached: false })
    syncShortcuts()
  })
  OverlayController.events.on('focus', () => {
    if (onForeignWindow || !foregroundIsGame()) return hideOnForeignWindow()
    gameFocused = true
    boxInteractive = false
    syncShortcuts()
  })
  OverlayController.events.on('blur', () => {
    gameFocused = false
    // Si el foco pasa al propio overlay, los atajos siguen activos.
    syncShortcuts()
  })
  attachedTitle = s.windowTitle
  OverlayController.attachByTitle(overlayWin, s.windowTitle)
  setInterval(updateBoxInteractivity, 50)
}

// ---------- Zonas clicables con el overlay "cerrado" ----------
// La ventana del overlay deja pasar los clics al juego. Para que la caja de la guía
// se pueda usar (botones, arrastrar, pistas), el renderer informa de su rectángulo
// y aquí se mira la posición del cursor: solo encima de la caja la ventana acepta el ratón.

interface Rect { x: number; y: number; width: number; height: number }
let hitRegions: Rect[] = []
let holdInteractive = false
let boxInteractive = false

function updateBoxInteractivity() {
  if (!overlayWin || overlayWin.isDestroyed() || overlayActive || !overlayWin.isVisible()) {
    boxInteractive = false
    return
  }
  const p = screen.getCursorScreenPoint()
  const b = overlayWin.getBounds()
  const x = p.x - b.x
  const y = p.y - b.y
  const inside = holdInteractive || hitRegions.some((r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height)
  if (inside === boxInteractive) return
  boxInteractive = inside
  overlayWin.setIgnoreMouseEvents(!inside)
  // Al hacer clic en la caja el juego pierde el foco y la librería ocultaría el overlay,
  // salvo que sepa que el foco va al overlay. Se le avisa sin robar el foco al juego.
  const ctl = OverlayController as unknown as { focusNext?: string }
  if (inside) ctl.focusNext = 'overlay'
  else if (isFocused(overlayWin)) OverlayController.focusTarget() // al salir, el foco vuelve al juego
  else if (ctl.focusNext === 'overlay') ctl.focusNext = undefined
}

function createDesktopWindow() {
  if (desktopWin && !desktopWin.isDestroyed()) {
    desktopWin.show()
    desktopWin.focus()
    return
  }
  desktopWin = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 820,
    minHeight: 560,
    backgroundColor: '#0b0a09',
    title: 'PoE Totally Tool',
    autoHideMenuBar: true,
    // Barra de título propia (la dibuja el renderer) con los botones nativos de Windows.
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0b0a09', symbolColor: '#c9a24b', height: 38 },
    webPreferences,
  })
  loadRenderer(desktopWin, 'window')
  desktopWin.on('closed', () => {
    desktopWin = null
    syncShortcuts()
  })
  syncShortcuts()
}

function broadcast(channel: string, payload?: unknown) {
  for (const w of [overlayWin, desktopWin]) {
    if (w && !w.isDestroyed()) w.webContents.send(channel, payload)
  }
}

// ---------- Mostrar / ocultar el overlay ----------

function showPanel(panel: PanelId, payload?: unknown) {
  lastPanel = panel
  if (alive(overlayWin) && (gameFocused || overlayActive)) {
    overlayActive = true
    overlayWin.setIgnoreMouseEvents(false)
    OverlayController.activateOverlay()
    overlayWin.webContents.send('panel:show', { panel, payload })
  } else {
    // Sin juego: se usa la ventana de escritorio.
    createDesktopWindow()
    const send = () => desktopWin?.webContents.send('panel:show', { panel, payload })
    if (desktopWin?.webContents.isLoading()) desktopWin.webContents.once('did-finish-load', send)
    else send()
  }
}

function hideOverlay() {
  if (!alive(overlayWin) || !overlayActive) return
  overlayActive = false
  overlayWin.webContents.send('panel:hide')
  overlayWin.setIgnoreMouseEvents(true, { forward: true })
  OverlayController.focusTarget()
}

// ---------- Atajos ----------

/** Los atajos solo se registran con el juego (o la app) en primer plano para no robar teclas a otras apps. */
/** Una ventana puede estar ya destruida (p. ej. al reiniciar la app para cambiar de juego). */
const alive = (w: BrowserWindow | null): w is BrowserWindow => !!w && !w.isDestroyed()
const isFocused = (w: BrowserWindow | null) => alive(w) && w.isFocused()

function syncShortcuts() {
  if (quitting) return
  const shouldRegister =
    gameFocused || overlayActive || STANDALONE || isFocused(desktopWin) || isFocused(overlayWin)
  globalShortcut.unregisterAll()
  if (!shouldRegister) return
  const s = loadSettings()
  const busy: string[] = []
  const bind = (accel: string | undefined, fn: () => void) => {
    if (!accel) return
    try {
      if (!globalShortcut.register(accel, fn)) busy.push(accel)
    } catch (e) {
      console.warn(`Atajo no válido: ${accel}`, e)
    }
  }

  bind(s.hotkeys.toggleOverlay, () => (overlayActive ? hideOverlay() : showPanel(lastPanel)))
  bind(s.hotkeys.home, () => (overlayActive && lastPanel === 'home' ? hideOverlay() : showPanel('home')))
  bind(s.hotkeys.leveling, () => showPanel('leveling'))
  bind(s.hotkeys.layouts, () => (overlayActive && lastPanel === 'layouts' ? hideOverlay() : showPanel('layouts')))
  bind(s.hotkeys.guidePrev, () => setPage(prevVisible(guidePages(), loadSettings().leveling.page - 1)))
  bind(s.hotkeys.guideNext, () => setPage(nextVisible(guidePages(), loadSettings().leveling.page + 1)))
  bind(s.hotkeys.regex, () => showPanel('regex'))
  bind(s.hotkeys.priceCheck, async () => {
    if (!gameFocused) return showPanel('price')
    const text = await copyItemUnderCursor()
    showPanel('price', text ? { itemText: text } : { error: tr('No hay ningún objeto bajo el cursor.') })
  })
  bind(s.hotkeys.pob, () => showPanel('pob'))
  bind(s.hotkeys.pobCompare, async () => {
    if (!gameFocused) return showPanel('pob', { tab: 'item' })
    const text = await copyItemUnderCursor()
    showPanel('pob', text ? { tab: 'item', itemText: text } : { tab: 'item', error: tr('No hay ningún objeto bajo el cursor.') })
  })
  bind(s.hotkeys.rewardPrices, () => (rewardTimer && !loadSettings().rewardPricesAuto ? stopRewardScan() : startRewardScan(true)))
  for (const preset of s.regexPresets) {
    bind(preset.hotkey, () => {
      if (gameFocused) pasteIntoStashSearch(preset.regex)
    })
  }
  // Comandos de chat (F5 → /hideout...): solo con el juego delante, para no escribir en otra ventana.
  for (const cmd of s.chatCommands) {
    const line = chatLine(cmd.command)
    if (!line) continue
    bind(cmd.hotkey, () => {
      if (gameFocused) sendChatCommand(line)
    })
  }
  setBusyHotkeys(busy)
}

// ---------- Precios de la lista de recompensas (Expedición) ----------
// Con el atajo (o siempre, si está activado en Ajustes) se lee la pantalla con el OCR de Windows cada poco,
// mientras la lista esté abierta: así los precios siguen a la lista al hacer scroll y se van al cerrarla.

let rewardTimer: NodeJS.Timeout | null = null
let rewardBusy = false
let rewardMisses = 0
let rewardErrors = 0
let rewardIdx: { prices: Record<string, number>; idx: PriceIndex } | null = null
const REWARD_EVERY_MS = 1200

async function rewardLeague(): Promise<string> {
  const s = loadSettings()
  if (s.league) return s.league
  const r = await tradeApi.leagues()
  return (r.result ?? []).find((l: any) => !l.realm || l.realm === 'poe2')?.id ?? 'Standard'
}

// Lo que poe.ninja no tiene (gemas sueltas como "Skill: Rain of Blades", y algunas runas) se mira en trade:
// mediana de los 10 anuncios más baratos. Una búsqueda por objeto cada 30 min como mucho; mientras llega,
// la fila sale con "…" y la siguiente lectura ya la trae.
const tradePrices = new Map<string, { at: number; ex: number | null | undefined }>()
let tradeCurrencies: Promise<Map<string, string>> | null = null
/** Nombres de la lista oficial de trade (monedas, runas, núcleos…) para reconocer filas que poe.ninja no tiene. */
let tradeNameIdx: PriceIndex | null = null

function currencyNames(): Promise<Map<string, string>> {
  tradeCurrencies ??= tradeApi.static().then((r) => {
    const m = new Map<string, string>()
    for (const g of r.result ?? []) for (const e of g.entries ?? []) if (e.id && e.text) m.set(e.id, e.text)
    return m
  })
  tradeCurrencies.catch(() => (tradeCurrencies = null))
  return tradeCurrencies
}

function tradePrice(type: string, gem: boolean, prices: Record<string, number>): number | null | undefined {
  const key = type.toLowerCase()
  const c = tradePrices.get(key)
  if (c && (c.ex === undefined || Date.now() - c.at < 30 * 60_000)) return c.ex
  const entry: { at: number; ex: number | null | undefined } = { at: Date.now(), ex: undefined }
  tradePrices.set(key, entry)
  void (async () => {
    try {
      const league = await rewardLeague()
      const body = {
        query: { status: { option: 'available' }, type, ...(gem ? { filters: { misc_filters: { filters: { corrupted: { option: 'false' } } } } } : {}) },
        sort: { price: 'asc' },
      }
      const found = await tradeApi.search(league, body)
      if (!found.result.length) return void (entry.ex = null)
      const [listings, names] = await Promise.all([tradeApi.fetch(found.result.slice(0, 10), found.id), currencyNames()])
      const values = listings.result
        .map((r: any) => r?.listing?.price)
        .filter((p: any) => p?.amount > 0)
        .map((p: any) => p.amount * (prices[names.get(p.currency) ?? ''] ?? 0))
        .filter((v: number) => v > 0)
        .sort((a: number, b: number) => a - b)
      entry.ex = values.length ? values[Math.floor(values.length / 2)] : null
    } catch (e) {
      console.warn('Precio en trade:', type, e)
      entry.ex = null
    }
    entry.at = Date.now()
  })()
  return undefined
}

function sendRewards(payload: RewardPayload) {
  if (alive(overlayWin)) overlayWin.webContents.send('rewards:show', payload)
}

function startRewardScan(manual: boolean) {
  if (loadSettings().game !== 'poe2') return
  rewardMisses = 0
  if (manual) sendRewards({ labels: [], status: 'searching' })
  if (rewardTimer) return
  void scanRewards()
  rewardTimer = setInterval(() => void scanRewards(), REWARD_EVERY_MS)
}

function stopRewardScan(status?: 'none' | 'error', message?: string) {
  if (rewardTimer) clearInterval(rewardTimer)
  rewardTimer = null
  sendRewards({ labels: [], status, message })
}

async function scanRewards() {
  if (rewardBusy || !alive(overlayWin)) return
  const auto = loadSettings().rewardPricesAuto
  // Fuera del juego no se lee nada (el modo automático sigue esperando a que vuelvas).
  if (!gameFocused) {
    if (!auto) stopRewardScan()
    else sendRewards({ labels: [] })
    return
  }
  rewardBusy = true
  try {
    const game = overlayWin.getBounds()
    const [read, prices] = await Promise.all([readGameScreen(game), rewardLeague().then(ninjaPrices)])
    if (rewardIdx?.prices !== prices) rewardIdx = { prices, idx: buildPriceIndex(prices) }
    if (!tradeNameIdx) void currencyNames().then((m) => (tradeNameIdx = buildPriceIndex(Object.fromEntries([...m.values()].map((n) => [n, 1])))))
    const rows = findRewardRows(read.lines, rewardIdx.idx, read.width)
    const divine = prices['Divine Orb'] ?? 0
    const base = loadSettings().rewardCurrency === 'exalted'
      ? { unit: 'ex' as const, ex: 1 }
      : { unit: 'c' as const, ex: prices['Chaos Orb'] ?? 0 }
    const labels: RewardLabel[] = rows.map((r) => {
      let pending = false
      const tradeName = r.each === undefined ? (r.gem ?? (tradeNameIdx ? matchItem(r.name, tradeNameIdx)?.[0] : undefined)) : undefined
      if (tradeName) {
        const ex = tradePrice(tradeName, !!r.gem, prices)
        if (ex) Object.assign(r, { each: ex, approx: true })
        pending = ex === undefined
      }
      const f = formatReward(r, divine, base)
      return {
        x: read.area.x - game.x + r.right / read.scale + 14,
        y: read.area.y - game.y + r.y / read.scale,
        h: r.h / read.scale,
        text: f?.text ?? (pending ? '…' : '?'),
        unit: f?.unit,
      }
    })
    if (rows.length) {
      rewardMisses = 0
      sendRewards({ labels })
    } else if (++rewardMisses >= 3 && !auto) {
      // Con el atajo: si no hay lista, se para (y se avisa si no llegó a verse nunca).
      stopRewardScan('none')
    } else sendRewards({ labels: [], status: auto ? undefined : 'searching' })
    rewardErrors = 0
  } catch (e) {
    // Un fallo suelto (captura u OCR) no corta la lectura: se reintenta en la siguiente.
    console.warn('Precios en pantalla:', e)
    if (++rewardErrors >= 3) {
      rewardErrors = 0
      stopRewardScan('error', e instanceof Error ? e.message : String(e))
    }
  } finally {
    rewardBusy = false
  }
}

/** Modo automático: escanea siempre con el juego delante. */
function syncRewardAuto() {
  const s = loadSettings()
  if (s.rewardPricesAuto && s.game === 'poe2') startRewardScan(false)
  else if (rewardTimer) stopRewardScan()
}

/** Atajos que Windows no nos deja usar porque otra app ya los tiene (p. ej. Ctrl+D con Copilot). */
let busyHotkeys: string[] = []
const warnedHotkeys = new Set<string>()
function setBusyHotkeys(busy: string[]) {
  if (busy.join() !== busyHotkeys.join()) {
    busyHotkeys = busy
    broadcast('hotkeys:busy', busy)
  }
  // Aviso de Windows una vez por atajo y sesión, para que se entienda por qué la tecla abre otra cosa.
  const fresh = busy.filter((a) => !warnedHotkeys.has(a))
  if (!fresh.length || !Notification.isSupported()) return
  fresh.forEach((a) => warnedHotkeys.add(a))
  const keys = fresh.map((a) => a.replace(/CommandOrControl|CmdOrCtrl/g, 'Ctrl')).join(', ')
  const n = new Notification({
    title: tr('Atajo ocupado por otra app: {keys}', { keys }),
    body: tr('Otra aplicación (por ejemplo Copilot) ya usa esa tecla. Cámbiala en Ajustes → Atajos.'),
  })
  n.on('click', () => showPanel('settings'))
  n.show()
}

// ---------- Client.txt / leveo ----------

let saveTimer: NodeJS.Timeout | null = null
/** Si no se encuentra Client.txt, se vuelve a buscar cada minuto (juego instalado o disco conectado después). */
let logRetry: NodeJS.Timeout | null = null
function startLogWatcher() {
  if (logRetry) clearTimeout(logRetry)
  logRetry = null
  const s = loadSettings()
  const path = findClientLog(s.game ?? 'poe2', s.clientLogPath)
  broadcast('log:status', { path })
  if (!path) {
    logRetry = setTimeout(startLogWatcher, 60_000)
    return
  }
  logWatcher.start(path)
}

// Páginas de la guía con las opciones actuales (se recalculan solo si cambian).
let pagesCache: { key: string; pages: GuidePage[] } | null = null
/** Variante de la guía (por defecto o importada, y sus opciones): cada una tiene su propio PB de speedrun. */
function guideVariant(): string {
  const s = loadSettings()
  return guideVariantKey(!!s.customGuide, s.leveling)
}
function guidePages(): GuidePage[] {
  const s = loadSettings()
  const guide = s.customGuide ?? DEFAULT_GUIDE
  const key = guideVariant()
  if (pagesCache?.key !== key || (s.customGuide && pagesCache.pages.length !== guide.flat().length)) {
    pagesCache = { key, pages: flattenGuide(guide, s.leveling) }
  }
  return pagesCache.pages
}

function updateLeveling(leveling: LevelingState, persistNow = false) {
  const s = loadSettings()
  // El estado en memoria se actualiza ya; el disco, de forma diferida.
  s.leveling = leveling
  broadcast('leveling:state', leveling)
  if (saveTimer) clearTimeout(saveTimer)
  if (persistNow) saveSettings({ leveling })
  else saveTimer = setTimeout(() => saveSettings({ leveling: loadSettings().leveling }), 1000)
}

function setPage(page: number) {
  updateLeveling({ ...loadSettings().leveling, page }, true)
}

// ---------- Modo streamer del speedrun ----------
// Escucha el teclado y el ratón sin quitarle nada al juego (uiohook solo observa): Esc pausa el cronómetro
// mientras el streamer está en el menú y seguir jugando lo reanuda. Solo funciona con el modo activo.
let inputHook = false
let escDown = false
function syncInputHook() {
  const sr = loadSettings().leveling.speedrun
  const want = !!(sr?.on && sr.streamer)
  if (want === inputHook) return
  inputHook = want
  if (want) uIOhook.start()
  else uIOhook.stop()
}
function menuInput(input: MenuInput) {
  if (!inputHook || !gameFocused) return
  const l = loadSettings().leveling
  const next = onMenuInput(l, input)
  if (next !== l) updateLeveling(next, true)
}
uIOhook.on('keydown', (e) => {
  if (e.keycode !== UiohookKey.Escape) return menuInput('other')
  if (escDown) return // tecla mantenida: el sistema repite el keydown
  escDown = true
  menuInput('escape')
})
uIOhook.on('keyup', (e) => {
  if (e.keycode === UiohookKey.Escape) escDown = false
})
uIOhook.on('mousedown', () => menuInput('other'))

let sawLoadedLine = false
logWatcher.on('event', (ev) => {
  const leveling = loadSettings().leveling
  if (ev.type === 'area' && gameInfo(loadSettings().game).features.leveling) updateLeveling(onAreaEntered(guidePages(), leveling, ev.areaId, ev.areaLevel, Date.now(), guideVariant()))
  if (ev.type === 'loaded') {
    sawLoadedLine = true
    const next = onBack(onZoneLoaded(leveling))
    if (next !== leveling) updateLeveling(next, true)
  }
  // Al salir del personaje se para el cronómetro; vuelve a contar al acabar la carga de la siguiente zona.
  if (ev.type === 'logout') {
    const next = onAway(leveling)
    if (next !== leveling) updateLeveling(next, true)
  }
  // Por si esta versión del juego no escribe la línea de fin de carga: se reanuda al entrar en la zona.
  if (ev.type === 'area' && !sawLoadedLine) {
    const l = loadSettings().leveling
    const next = onBack(l)
    if (next !== l) updateLeveling(next, true)
  }
  if (ev.type === 'zone') updateLeveling({ ...leveling, zoneName: ev.zone })
  if (ev.type === 'level') updateLeveling({ ...leveling, characterLevel: ev.level, characterName: ev.character })
  if (ev.type === 'level') plans.onLevel(ev.level, ev.character)
})

// ---------- IPC ----------

const EXTERNAL_HOSTS = [
  'www.pathofexile.com',
  'pathofexile.com',
  'www.poe2wiki.net',
  'poe2db.tw',
  'www.poewiki.net',
  'poedb.tw',
  'poe.ninja',
  'pobb.in',
  'maxroll.gg',
  'mobalytics.gg',
  'github.com',
]

function registerIpc() {
  ipcMain.handle('settings:get', () => loadSettings())
  ipcMain.handle('settings:set', (_e, patch: Partial<Settings>) => {
    const before = loadSettings()
    const pathChanged = patch.clientLogPath !== undefined && patch.clientLogPath !== before.clientLogPath
    const titleChanged = patch.windowTitle !== undefined && patch.windowTitle !== before.windowTitle
    const s = saveSettings(patch)
    broadcast('settings:changed', s)
    if (patch.hotkeys || patch.regexPresets || patch.chatCommands) syncShortcuts()
    if (patch.rewardPricesAuto !== undefined) syncRewardAuto()
    if (pathChanged) startLogWatcher()
    if ((patch.locale && patch.locale !== before.locale) || patch.guideOverlay !== undefined) setTrayMenu()
    if (titleChanged) {
      // El overlay se engancha por título al arrancar: hay que reiniciar.
      quitting = true
      globalShortcut.unregisterAll()
      app.relaunch()
      app.exit(0)
    }
    return s
  })
  ipcMain.handle('game:select', (_e, id: GameId) => {
    if (!GAMES[id]) return loadSettings()
    const before = loadSettings()
    if (before.game === id) return before
    const s = saveSettings(switchGame(before, id))
    // El overlay se engancha a la ventana del juego al arrancar: si cambia, se reinicia la app.
    if (s.windowTitle !== attachedTitle) {
      quitting = true
      globalShortcut.unregisterAll()
      app.relaunch()
      app.exit(0)
      return s
    }
    setTradeGame(id)
    syncInputHook()
    pagesCache = null
    broadcast('settings:changed', s)
    syncShortcuts()
    startLogWatcher()
    return s
  })
  // Portadas propias: la imagen se copia a la carpeta de la app y se envía como data URL.
  const coverDir = () => join(app.getPath('userData'), 'covers')
  const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' }
  ipcMain.handle('cover:get', () => {
    const out: Partial<Record<GameId, string>> = {}
    for (const [id, file] of Object.entries(loadSettings().covers ?? {})) {
      const path = join(coverDir(), file as string)
      const mime = MIME[extname(path).toLowerCase()]
      if (mime && existsSync(path)) out[id as GameId] = `data:${mime};base64,${readFileSync(path).toString('base64')}`
    }
    return out
  })
  ipcMain.handle('cover:pick', async (e, id: GameId) => {
    if (!GAMES[id]) return false
    const win = BrowserWindow.fromWebContents(e.sender) ?? undefined
    const res = await dialog.showOpenDialog(win!, {
      title: `Portada de ${GAMES[id].name}`,
      filters: [{ name: tr('Imágenes'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
      properties: ['openFile'],
    })
    const src = res.filePaths[0]
    if (res.canceled || !src) return false
    mkdirSync(coverDir(), { recursive: true })
    const old = loadSettings().covers?.[id]
    if (old) rmSync(join(coverDir(), old), { force: true })
    const file = `${id}-${Date.now()}${extname(src).toLowerCase()}`
    copyFileSync(src, join(coverDir(), file))
    broadcast('settings:changed', saveSettings({ covers: { ...loadSettings().covers, [id]: file } }))
    return true
  })
  ipcMain.handle('cover:reset', (_e, id: GameId) => {
    const covers = { ...loadSettings().covers }
    if (covers[id]) rmSync(join(coverDir(), covers[id]!), { force: true })
    delete covers[id]
    broadcast('settings:changed', saveSettings({ covers }))
  })
  ipcMain.handle('leveling:reset', () => {
    const leveling = initialState(loadSettings().leveling)
    updateLeveling(leveling, true)
    return leveling
  })
  ipcMain.handle('leveling:setPage', (_e, page: number) => {
    const pages = guidePages()
    setPage(Math.max(0, Math.min(page, pages.length - 1)))
    return loadSettings().leveling
  })
  ipcMain.handle('leveling:step', (_e, dir: 1 | -1) => {
    const pages = guidePages()
    const cur = loadSettings().leveling.page
    // Pasar de página a mano cuenta como completarla (split manual si Client.txt no la detecta).
    if (dir > 0 && pages[cur]) updateLeveling(completePages(pages, loadSettings().leveling, cur, cur, guideVariant()), true)
    setPage(dir > 0 ? nextVisible(pages, cur + 1) : prevVisible(pages, cur - 1))
    return loadSettings().leveling
  })
  // Speedrun: activar, modo de splits, pausa, empezar ya y borrar el récord.
  ipcMain.handle('leveling:speedrun', (_e, action: { on?: boolean; mode?: SplitMode; streamer?: boolean; pause?: boolean; start?: boolean; clearPb?: boolean }) => {
    let l = loadSettings().leveling
    const opts = { ...(action.on !== undefined ? { on: action.on } : {}), ...(action.mode ? { mode: action.mode } : {}), ...(action.streamer !== undefined ? { streamer: action.streamer } : {}) }
    if (Object.keys(opts).length) l = { ...l, speedrun: { ...l.speedrun, ...opts } }
    if (action.pause) l = togglePause(l)
    if (action.start && l.runStartedAt === undefined) l = { ...l, runStartedAt: Date.now(), startPending: undefined }
    if (action.clearPb) {
      const id = `${guideVariant()}|${l.speedrun.mode}`
      const pbs = { ...l.speedrun.pbs }
      const golds = { ...l.speedrun.golds }
      delete pbs[id]
      delete golds[id]
      l = { ...l, speedrun: { ...l.speedrun, pbs, golds } }
    }
    updateLeveling(l, true)
    syncInputHook()
    return l
  })
  ipcMain.handle('leveling:options', (_e, opts: { leagueStart?: boolean; optionals?: boolean }) => {
    const cur = loadSettings().leveling
    updateLeveling({ ...cur, ...opts }, true)
    // Si la página actual queda oculta con las nuevas opciones, se pasa a la siguiente visible.
    setPage(nextVisible(guidePages(), cur.page))
    return loadSettings().leveling
  })
  // Zonas del overlay que aceptan el ratón aunque esté "cerrado" (la caja de la guía).
  ipcMain.handle('overlay:regions', (_e, regions: Rect[]) => {
    hitRegions = Array.isArray(regions) ? regions : []
  })
  // Mientras se arrastra la caja, la ventana sigue aceptando el ratón aunque el cursor se escape.
  ipcMain.handle('overlay:hold', (_e, on: boolean) => {
    holdInteractive = !!on
  })
  ipcMain.handle('log:status', () => ({ path: logWatcher.currentPath }))
  ipcMain.handle('game:status', () => ({ attached: gameAttached }))

  ipcMain.handle('trade:leagues', () => tradeApi.leagues())
  ipcMain.handle('trade:stats', () => tradeApi.stats())
  ipcMain.handle('trade:items', () => tradeApi.items())
  ipcMain.handle('trade:wait', () => tradeApi.waitSeconds())
  ipcMain.handle('trade:static', () => tradeApi.static())
  ipcMain.handle('trade:search', (_e, league: string, body: unknown) => tradeApi.search(league, body))
  ipcMain.handle('trade:fetch', (_e, ids: string[], queryId: string) => tradeApi.fetch(ids, queryId))
  ipcMain.handle('trade:exchange', (_e, league: string, body: unknown) => tradeApi.exchange(league, body))

  ipcMain.handle('overlay:hide', () => hideOverlay())
  ipcMain.handle('panel:open', (_e, panel: PanelId) => showPanel(panel))
  ipcMain.handle('regex:paste', async (_e, text: string) => {
    hideOverlay()
    await new Promise((r) => setTimeout(r, 120))
    if (gameFocused) await pasteIntoStashSearch(text)
  })
  ipcMain.handle('plans:state', () => plans.state())
  ipcMain.handle('plans:scan', () => plans.scan())
  ipcMain.handle('plans:create', (_e, key: string) => {
    const l = loadSettings().leveling
    return plans.create(key, l.characterLevel, l.characterName)
  })
  ipcMain.handle('plans:importFiles', (e) => {
    const l = loadSettings().leveling
    return plans.importFiles(BrowserWindow.fromWebContents(e.sender), l.characterLevel, l.characterName)
  })
  ipcMain.handle('plans:setVersion', (_e, id: string, index: number) => plans.setVersion(id, index))
  ipcMain.handle('plans:update', (_e, id: string, patch: plans.PlanPatch) => plans.update(id, patch))
  ipcMain.handle('plans:track', (_e, id: string | null) => plans.track(id))
  ipcMain.handle('plans:storeOriginals', (_e, id: string) => plans.storeOriginals(id))
  ipcMain.handle('plans:restoreOriginals', (_e, id: string) => plans.restoreOriginals(id))
  ipcMain.handle('plans:remove', (_e, id: string) => plans.remove(id))
  ipcMain.handle('plans:detail', (_e, id: string, index: number) => plans.detail(id, index))
  ipcMain.handle('plans:answer', (_e, accept: boolean) => plans.answer(accept))
  ipcMain.handle('plans:openFolder', () => plans.openFolder())
  ipcMain.handle('plans:openLibrary', () => plans.openLibrary())
  ipcMain.handle('plans:exportPob', (_e, xml: string, name: string, link?: string) => plans.exportPob(xml, name, link))
  ipcMain.handle('pob:status', () => pob.status())
  ipcMain.handle('pob:install', (_e, force?: boolean) => pob.install(!!force))
  ipcMain.handle('pob:resolve', (_e, input: string) => pob.resolve(input))
  ipcMain.handle('pob:summary', (_e, xml: string) => pob.summary(xml))
  ipcMain.handle('pob:compareItem', (_e, xml: string, itemText: string) => pob.compareItem(xml, itemText))
  ipcMain.handle('pob:tree', (_e, xml: string, version: string) => pob.treeGeometry(xml, version))
  ipcMain.handle('pob:recommend', (_e, xml: string, kpi: PobKpi, guideItems: { slot: string; raw: string }[]) => pob.recommend(xml, kpi, guideItems))
  ipcMain.handle('pob:scoreItems', (_e, xml: string, kpi: PobKpi, slot: string, items: string[]) => pob.scoreItems(xml, kpi, slot, items))
  ipcMain.handle('pob:craftData', () => pob.craftData())
  ipcMain.handle('pob:runeList', () => pob.runeList())
  ipcMain.handle('pob:edit', (_e, xml: string, ops: PobEditOp[]) => pob.edit(xml, ops))
  ipcMain.handle('pob:blank', (_e, className: string, ascendancy?: string, level?: number) => pob.blank(className, ascendancy, level))
  ipcMain.handle('pob:uniqueAdvisor', (_e, xml: string, slot: string) => pob.uniqueAdvisor(xml, slot))
  ipcMain.handle('pob:runeOptions', (_e, xml: string, slot: string, index: number) => pob.runeOptions(xml, slot, index))
  ipcMain.handle('pob:gemInsights', (_e, xml: string) => pob.gemInsights(xml))
  // Captura un trozo de la ventana (la tarjeta de la build) y la copia o la guarda como PNG.
  ipcMain.handle('win:captureRect', async (e, rect: { x: number; y: number; width: number; height: number }, mode: 'copy' | 'save', name?: string) => {
    const r = { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) }
    const img = await e.sender.capturePage(r)
    // Para copiar, el PNG vuelve a la ventana, que lo pone en el portapapeles.
    if (mode === 'copy') return img.toPNG().toString('base64')
    const win = BrowserWindow.fromWebContents(e.sender) ?? undefined
    const res = await dialog.showSaveDialog(win!, { defaultPath: (name || 'build').replace(/[\/:*?"<>|]/g, '') + '.png', filters: [{ name: 'PNG', extensions: ['png'] }] })
    if (res.canceled || !res.filePath) return false
    writeFileSync(res.filePath, img.toPNG())
    return true
  })
  ipcMain.handle('pob:calcs', (_e, xml: string) => pob.calcs(xml))
  ipcMain.handle('pob:whatIf', (_e, xml: string) => pob.whatIf(xml))
  ipcMain.handle('pob:nodePreview', (_e, xml: string, id: number, mode?: number) => pob.nodePreview(xml, id, mode ?? 0))
  ipcMain.handle('pob:gemList', () => pob.gemList())
  ipcMain.handle('pob:classes', () => pob.classes())
  ipcMain.handle('pob:configOptions', (_e, xml: string) => pob.configOptions(xml))
  ipcMain.handle('pob:gemPlan', (_e, xml: string) => pob.gemPlan(xml))
  ipcMain.handle('ninja:prices', (_e, league: string) => ninjaPrices(league))
  ipcMain.handle('ninja:categories', (_e, league: string) => ninjaCategories(league))
  ipcMain.handle('ninja:overview', (_e, league: string, type: string, force?: boolean) => ninjaOverview(league, type, force))
  ipcMain.handle('pob:encode', (_e, xml: string) => encodeBuildCode(xml))
  // Economía: cookie de sesión (cifrada) y prueba de acceso al alijo de PoE2.
  ipcMain.handle('hotkeys:busy', () => busyHotkeys)
  ipcMain.handle('update:status', () => updateStatus())
  ipcMain.handle('update:check', () => checkNow())
  ipcMain.handle('update:apply', () =>
    applyUpdate(() => {
      quitting = true
      globalShortcut.unregisterAll()
    }),
  )
  ipcMain.handle('open-external', (_e, url: string) => {
    try {
      const u = new URL(url)
      if (u.protocol === 'https:' && EXTERNAL_HOSTS.includes(u.hostname)) shell.openExternal(url)
    } catch {}
  })
}

// ---------- Arranque ----------

/** Icono de la bandeja (el mismo de la app, a 16 y 32 px para pantallas con escala). */
function makeTrayIcon() {
  const img = nativeImage.createFromBuffer(Buffer.from(TRAY_16, 'base64'))
  img.addRepresentation({ scaleFactor: 2, buffer: Buffer.from(TRAY_32, 'base64') })
  return img
}

/** Menú de la bandeja (se rehace al cambiar de idioma). */
function setTrayMenu() {
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      { label: tr('Abrir ventana'), click: () => createDesktopWindow() },
      { label: tr('Guía de leveo'), click: () => showPanel('leveling') },
      {
        label: tr('Guía de leveo en el juego'),
        type: 'checkbox',
        checked: loadSettings().guideOverlay,
        click: (item) => broadcast('settings:changed', saveSettings({ guideOverlay: item.checked })),
      },
      { label: tr('Ajustes'), click: () => showPanel('settings') },
      { type: 'separator' },
      { label: tr('Salir'), click: () => app.quit() },
    ]),
  )
}

function createTray() {
  tray = new Tray(makeTrayIcon())
  tray.setToolTip('PoE Totally Tool')
  setTrayMenu()
  tray.on('double-click', () => createDesktopWindow())
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => createDesktopWindow())
  app.whenReady().then(() => {
    registerIpc()
    // La prueba de Economía con la cookie de sesión (0.4.x en desarrollo) dejaba la cookie cifrada aquí: ya no se usa.
    for (const f of ['session.bin', 'account.json']) rmSync(join(app.getPath('userData'), f), { force: true })
    setTradeGame(loadSettings().game ?? 'poe2')
    // Progreso guardado con la guía de antes de la 1.0: se recoloca en la guía nueva.
    if (!loadSettings().customGuide) {
      const moved = migrateGuide(guidePages(), loadSettings().leveling)
      if (moved) saveSettings({ leveling: moved })
    }
    createTray()
    createOverlayWindow()
    // Al abrir el ejecutable se muestra la ventana principal (elegir juego, herramientas).
    // Al cerrarla, la app sigue en la bandeja con el overlay activo.
    if (!process.argv.includes('--hidden')) createDesktopWindow()
    startLogWatcher()
    syncShortcuts()
    syncInputHook()
    syncRewardAuto()
    startUpdater((s) => broadcast('update:status', s), () => createDesktopWindow())
    // Si la app arranca con un run en marcha y el juego no está abierto, el cronómetro no sigue contando.
    setTimeout(() => {
      if (gameAttached) return
      const l = loadSettings().leveling
      const away = onAway(l)
      if (away !== l) updateLeveling(away, true)
    }, 5000)
    app.on('browser-window-focus', syncShortcuts)
    app.on('browser-window-blur', () => setTimeout(syncShortcuts, 50))
  })
  app.on('window-all-closed', () => {
    // La app vive en la bandeja del sistema.
  })
  app.on('before-quit', () => (quitting = true))
  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    if (inputHook) uIOhook.stop()
    pob.stop()
    stopOcr()
  })
}
