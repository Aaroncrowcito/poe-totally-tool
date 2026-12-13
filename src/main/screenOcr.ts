// Lectura de texto de la pantalla con el OCR que trae Windows (Windows.Media.Ocr), para los precios de las
// listas de recompensas (Expedición). Sin dependencias nativas: un proceso de PowerShell se queda abierto
// (arrancarlo cuesta ~1 s) y recibe por stdin la ruta de una captura; devuelve una línea JSON con el texto.
// Solo lee la pantalla: no toca el juego ni su memoria.
import { app, desktopCapturer, screen, type Rectangle } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { OcrLine } from '../shared/rewardPrices'

// Solo ASCII: PowerShell 5.1 lee los .ps1 sin BOM con la página de códigos del sistema.
const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1' })[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(); $task.Result }
# El juego va en ingles: mejor el motor en ingles si Windows lo tiene; si no, el del idioma del usuario.
$en = [Windows.Globalization.Language]::new('en-US')
if ([Windows.Media.Ocr.OcrEngine]::IsLanguageSupported($en)) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($en) }
else { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
if ($engine -eq $null) { '{"error":"no-engine"}'; exit 1 }
'{"ready":true,"lang":"' + $engine.RecognizerLanguage.LanguageTag + '"}'
while ($true) {
  $path = [Console]::In.ReadLine()
  if ($path -eq $null) { break }
  $stream = $null; $bmp = $null
  try {
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bmp = Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    # El archivo se cierra antes de leer el texto: la app ya puede borrarlo o escribir el siguiente.
    $stream.Dispose(); $stream = $null
    $res = Await ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
    $out = foreach ($l in $res.Lines) {
      $w = @($l.Words)
      $x1 = 1e9; $y1 = 1e9; $x2 = 0; $y2 = 0
      foreach ($word in $w) { $r = $word.BoundingRect; $x1 = [Math]::Min($x1, $r.X); $y1 = [Math]::Min($y1, $r.Y); $x2 = [Math]::Max($x2, $r.X + $r.Width); $y2 = [Math]::Max($y2, $r.Y + $r.Height) }
      @{ text = $l.Text; x = [int]$x1; y = [int]$y1; w = [int]($x2 - $x1); h = [int]($y2 - $y1) }
    }
    ConvertTo-Json -Compress -Depth 3 @{ lines = @($out) }
  } catch {
    ConvertTo-Json -Compress @{ error = $_.Exception.Message }
  } finally {
    if ($stream -ne $null) { $stream.Dispose() }
    if ($bmp -ne $null) { $bmp.Dispose() }
  }
}
`

type Pending = { resolve: (v: any) => void; reject: (e: Error) => void }

class OcrServer {
  private proc: ChildProcessWithoutNullStreams | null = null
  private ready: Promise<void> | null = null
  private queue: Pending[] = []
  private buf = ''
  lang = ''

  private start(): Promise<void> {
    if (this.ready) return this.ready
    const dir = join(app.getPath('userData'), 'ocr')
    mkdirSync(dir, { recursive: true })
    const file = join(dir, 'ocr-server.ps1')
    writeFileSync(file, SCRIPT, 'ascii')
    const proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true })
    this.proc = proc
    this.ready = new Promise<void>((resolve, reject) => {
      let started = false
      proc.stdout.setEncoding('utf8')
      proc.stdout.on('data', (chunk: string) => {
        this.buf += chunk
        let i: number
        while ((i = this.buf.indexOf('\n')) >= 0) {
          const line = this.buf.slice(0, i).trim()
          this.buf = this.buf.slice(i + 1)
          if (!line) continue
          let msg: any
          try {
            msg = JSON.parse(line)
          } catch {
            continue
          }
          if (!started) {
            started = true
            if (msg.ready) {
              this.lang = msg.lang
              resolve()
            } else reject(new Error(msg.error ?? 'OCR no disponible'))
            continue
          }
          const p = this.queue.shift()
          if (!p) continue
          if (msg.error) p.reject(new Error(msg.error))
          else p.resolve(msg.lines ?? [])
        }
      })
      proc.on('exit', () => {
        if (!started) reject(new Error('El OCR de Windows no arrancó'))
        for (const p of this.queue.splice(0)) p.reject(new Error('El OCR se cerró'))
        this.proc = null
        this.ready = null
      })
      proc.on('error', (e) => reject(e))
    })
    this.ready.catch(() => {
      this.ready = null
    })
    return this.ready
  }

  async read(png: string): Promise<OcrLine[]> {
    await this.start()
    return new Promise((resolve, reject) => {
      this.queue.push({ resolve, reject })
      this.proc!.stdin.write(png + '\n')
    })
  }

  stop() {
    this.proc?.kill()
    this.proc = null
    this.ready = null
  }
}

const server = new OcrServer()
export const stopOcr = () => server.stop()
let shot = 0
let cleaned = false

/** Capturas que se quedaron sin borrar en sesiones anteriores. */
function cleanOldShots(dir: string) {
  if (cleaned) return
  cleaned = true
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch {
    /* sin importancia */
  }
}

export interface ScreenRead {
  lines: OcrLine[]
  /** Zona leída en coordenadas de pantalla (DIP) y factor de escala de la pantalla: para colocar las etiquetas. */
  area: Rectangle
  scale: number
  width: number
}

/**
 * Captura la parte izquierda de la ventana del juego (donde salen las listas de recompensas) y la lee.
 * `game` es el rectángulo de la ventana del juego en DIP.
 */
export async function readGameScreen(game: Rectangle, part = 0.62): Promise<ScreenRead> {
  const display = screen.getDisplayMatching(game)
  const scale = display.scaleFactor
  const size = { width: Math.round(display.bounds.width * scale), height: Math.round(display.bounds.height * scale) }
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size })
  const src = sources.find((s) => s.display_id === String(display.id)) ?? sources[0]
  if (!src) throw new Error('No se pudo capturar la pantalla')
  // Zona: mitad izquierda larga de la ventana del juego, en píxeles de la captura.
  const area: Rectangle = { x: game.x, y: game.y, width: Math.round(game.width * part), height: game.height }
  const crop = {
    x: Math.max(0, Math.round((area.x - display.bounds.x) * scale)),
    y: Math.max(0, Math.round((area.y - display.bounds.y) * scale)),
    width: Math.round(area.width * scale),
    height: Math.round(area.height * scale),
  }
  const img = src.thumbnail.crop(crop)
  // Un archivo nuevo en cada lectura: si el anterior aún está abierto (por el OCR o por el antivirus,
  // que mira los archivos nuevos), escribir encima fallaba con "UNKNOWN: unknown error, open".
  const dir = join(app.getPath('temp'), 'poe-totally-tool-ocr')
  cleanOldShots(dir)
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `shot-${process.pid}-${++shot}.png`)
  writeFileSync(file, img.toPNG())
  try {
    const lines = await server.read(file)
    return { lines, area, scale, width: crop.width }
  } finally {
    try {
      rmSync(file, { force: true })
    } catch {
      // Si sigue abierto, se borra al limpiar la carpeta en el próximo arranque.
    }
  }
}
