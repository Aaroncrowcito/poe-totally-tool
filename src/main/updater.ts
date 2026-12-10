// Actualizaciones desde las releases de GitHub.
// - Instalada (Setup.exe): electron-updater baja la versión nueva en segundo plano y se instala al pulsar
//   "Reiniciar y actualizar" (o al cerrar la app).
// - Portable: no se puede reemplazar a sí misma, así que solo avisa y abre la descarga del exe nuevo.
// En los dos casos salta una notificación de Windows la primera vez que se ve una versión nueva.

import { app, Notification, shell } from 'electron'
import { autoUpdater } from 'electron-updater'
import { isNewer, type UpdateStatus } from '../shared/update'
import { tr } from '../shared/i18n'

const REPO = 'Aaroncrowcito/poe-totally-tool'
const CHECK_EVERY = 4 * 60 * 60 * 1000

const portable = !!process.env.PORTABLE_EXECUTABLE_FILE
let status: UpdateStatus = { state: 'none', current: app.getVersion(), portable }
let send: (s: UpdateStatus) => void = () => {}
let notified = ''
let onClick: () => void = () => {}

function set(patch: Partial<UpdateStatus>) {
  status = { ...status, ...patch }
  send(status)
  if (status.version && status.version !== notified && (status.state === 'ready' || (status.state === 'available' && portable))) {
    notified = status.version
    if (Notification.isSupported()) {
      const n = new Notification({
        title: tr('PoE Totally Tool {version} disponible', { version: status.version }),
        body: status.state === 'ready' ? tr('Ya está descargada: se instala al reiniciar la app.') : tr('Abre la app para descargar la versión nueva.'),
      })
      n.on('click', onClick)
      n.show()
    }
  }
}

/** Última release publicada en GitHub (para la versión portable o si falla electron-updater). */
async function checkGithub() {
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { 'User-Agent': 'PoE-Totally-Tool', Accept: 'application/vnd.github+json' },
    })
    if (!res.ok) return
    const rel = (await res.json()) as { tag_name: string; html_url: string; assets: { name: string; browser_download_url: string }[] }
    const version = rel.tag_name.replace(/^v/, '')
    if (!isNewer(version, app.getVersion())) return set({ state: 'none' })
    const asset = rel.assets.find((a) => (portable ? /portable\.exe$/i : /setup.*\.exe$/i).test(a.name))
    set({ state: 'available', version, url: asset?.browser_download_url ?? rel.html_url, page: rel.html_url })
  } catch {
    // Sin conexión: se volverá a mirar más tarde.
  }
}

async function check() {
  if (portable) return checkGithub()
  try {
    // Con la versión nueva ya bajada (o bajándose) no hace falta volver a mirar.
    if (status.state === 'ready' || status.state === 'downloading') return
    await autoUpdater.checkForUpdates()
  } catch {
    await checkGithub()
  }
}

export function startUpdater(notify: (s: UpdateStatus) => void, openApp: () => void) {
  send = notify
  onClick = openApp
  // En desarrollo no hay releases que comparar.
  if (!app.isPackaged) return
  if (!portable) {
    autoUpdater.autoDownload = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.on('update-available', (i) => set({ state: 'downloading', version: i.version, progress: 0 }))
    autoUpdater.on('download-progress', (p) => set({ state: 'downloading', progress: Math.round(p.percent) }))
    autoUpdater.on('update-downloaded', (i) => set({ state: 'ready', version: i.version }))
    autoUpdater.on('update-not-available', () => set({ state: 'none' }))
    autoUpdater.on('error', () => {
      // Si la descarga automática falla, al menos se avisa con el enlace de la release.
      if (status.state !== 'ready') checkGithub()
    })
  }
  setTimeout(check, 10_000)
  setInterval(check, CHECK_EVERY)
}

export const updateStatus = () => status

/** Botón de la app: instalar la versión descargada o abrir la descarga (portable). */
export function applyUpdate(beforeQuit: () => void) {
  if (status.state === 'ready' && !portable) {
    beforeQuit()
    autoUpdater.quitAndInstall()
  } else if (status.url) shell.openExternal(status.url)
}

/** Botón "Buscar actualizaciones": devuelve el estado al terminar de mirar. */
export async function checkNow(): Promise<UpdateStatus> {
  if (app.isPackaged) await check()
  return status
}
