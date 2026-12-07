// Pasa build/icon.svg y build/logo.svg a PNG con el propio Electron (mismo motor que la app, con la fuente
// Fontin del juego). Escribe:
//   build/icon.png            512x512, icono del instalador y del ejecutable
//   docs/logo.png             1200x600, logo para el README
//   src/main/trayIcon.ts      iconos de la bandeja (16/32 px) en base64
//   npx electron scripts/render-logo.mjs
import { app, BrowserWindow } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const FONTS = path.join(ROOT, 'src/renderer/src/assets/fonts')
app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.disableHardwareAcceleration()

let win
async function render(svgFile, w, h) {
  const svg = readFileSync(path.join(ROOT, svgFile), 'utf8').replace(/width="\d+" height="\d+"/, `width="${w}" height="${h}"`)
  const font = (n, f) => `@font-face{font-family:'${n}';src:url('data:font/woff;base64,${readFileSync(path.join(FONTS, f)).toString('base64')}') format('woff');font-weight:100 900}`
  const html = `<!doctype html><html><head><style>${font('Fontin SmallCaps', 'fontin-smallcaps-webfont.woff')}${font('Fontin', 'fontin-bold-webfont.woff')}
    html,body{margin:0;background:transparent;overflow:hidden}svg{display:block}</style></head><body>${svg}</body></html>`
  win.setContentSize(w, h)
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  await win.webContents.executeJavaScript('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 300)))')
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: w, height: h })
  return img
}

app.whenReady().then(async () => {
  win = new BrowserWindow({ width: 1200, height: 600, show: false, transparent: true, frame: false, useContentSize: true, backgroundColor: '#00000000' })
  mkdirSync(path.join(ROOT, 'docs'), { recursive: true })
  const icon = await render('build/icon.svg', 512, 512)
  writeFileSync(path.join(ROOT, 'build/icon.png'), icon.toPNG())
  const logo = await render('build/logo.svg', 1200, 600)
  writeFileSync(path.join(ROOT, 'docs/logo.png'), logo.toPNG())
  const t16 = icon.resize({ width: 16, height: 16, quality: 'best' }).toPNG().toString('base64')
  const t32 = icon.resize({ width: 32, height: 32, quality: 'best' }).toPNG().toString('base64')
  writeFileSync(
    path.join(ROOT, 'src/main/trayIcon.ts'),
    `// Generado por scripts/render-logo.mjs a partir de build/icon.svg. No editar a mano.\n` +
      `export const TRAY_16 = '${t16}'\nexport const TRAY_32 = '${t32}'\n`,
  )
  console.log('build/icon.png, docs/logo.png y src/main/trayIcon.ts')
  win.destroy()
  app.quit()
})
