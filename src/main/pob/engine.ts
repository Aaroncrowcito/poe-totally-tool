// Descarga y actualización del motor de Path of Building PoE2 (MIT,
// github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2). Se usa el manifest.xml que el
// propio PoB usa para actualizarse y se bajan solo los archivos de lógica y datos (~46 MB):
// sin imágenes ni texturas, que solo hacen falta para dibujar.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tr } from '../../shared/i18n'

export const POB_REPO = 'PathOfBuildingCommunity/PathOfBuilding-PoE2'
const UA = 'poe-totally-tool (open-source overlay, not affiliated with GGG)'
const CHECK_EVERY_MS = 12 * 3600 * 1000

export interface EngineStatus {
  /** Versión instalada (p. ej. "v0.23.1"). */
  version: string | null
  /** Carpeta con src/ y runtime/. */
  root: string | null
  busy: boolean
  /** 0..1 durante la descarga. */
  progress: number | null
  error: string | null
  /** Hay una versión más nueva descargada que se usará al reiniciar el motor. */
  latest: string | null
}

interface ManifestFile {
  name: string
  part: string
  sha1: string
  platform?: string
}

/** Qué archivos del manifest hacen falta para calcular (sin dibujar). */
export function wantedFile(f: ManifestFile): boolean {
  if (f.part === 'runtime') {
    if (f.platform && f.platform !== 'win32') return false
    return /^(lua51|lua-utf8|lzip|vcruntime140(_1)?|msvcp140)\.dll$/i.test(f.name) || f.name.startsWith('lua/')
  }
  if (f.part !== 'program' && f.part !== 'tree') return false
  if (/\.(png|jpe?g|webp|zst|dds|tga|gif|bmp|ico)$/i.test(f.name)) return false
  return true
}

export function parseManifest(xml: string): { version: string; sources: Record<string, string>; files: ManifestFile[] } {
  const attrs = (s: string) => Object.fromEntries([...s.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]))
  const version = /<Version number="([^"]+)"/.exec(xml)?.[1] ?? ''
  const sources: Record<string, string> = {}
  for (const m of xml.matchAll(/<Source ([^>]+)\/>/g)) {
    const a = attrs(m[1])
    if (a.platform && a.platform !== 'win32') continue
    sources[a.part] = a.url
  }
  const files = [...xml.matchAll(/<File ([^>]+)\/>/g)].map((m) => attrs(m[1]) as unknown as ManifestFile)
  return { version, sources, files }
}

/**
 * Archivos que HeadlessWrapper.lua carga con dofile y que no vienen en el manifest (p. ej. _SimpleGraphic.def.lua,
 * desde PoB2 0.24). Se bajan del mismo tag.
 */
export function headlessDeps(wrapper: string): string[] {
  return [...new Set([...wrapper.matchAll(/dofile\(\s*["']([\w./-]+\.lua)["']\s*\)/g)].map((m) => m[1]))].filter((f) => !f.includes('..'))
}

export class PobEngine {
  private state: EngineStatus = { version: null, root: null, busy: false, progress: null, error: null, latest: null }
  private job: Promise<EngineStatus> | null = null

  private base: string
  private onChange: (s: EngineStatus) => void

  constructor(base: string, onChange: (s: EngineStatus) => void) {
    this.base = base
    this.onChange = onChange
    const cur = this.readCurrent()
    if (cur && existsSync(join(base, cur.version, 'src', 'HeadlessWrapper.lua'))) {
      this.state.version = cur.version
      this.state.root = join(base, cur.version)
    }
  }

  status(): EngineStatus {
    return { ...this.state }
  }

  private set(p: Partial<EngineStatus>) {
    Object.assign(this.state, p)
    this.onChange(this.status())
  }

  private readCurrent(): { version: string; checked: number } | null {
    try {
      return JSON.parse(readFileSync(join(this.base, 'current.json'), 'utf8'))
    } catch {
      return null
    }
  }

  private writeCurrent(version: string) {
    mkdirSync(this.base, { recursive: true })
    writeFileSync(join(this.base, 'current.json'), JSON.stringify({ version, checked: Date.now() }))
  }

  /** Archivos que le faltan al arranque sin ventana de una instalación (descargas de versiones anteriores de la app). */
  private missingDeps(root: string): string[] {
    try {
      return headlessDeps(readFileSync(join(root, 'src', 'HeadlessWrapper.lua'), 'utf8')).filter((f) => !existsSync(join(root, 'src', f)))
    } catch {
      return []
    }
  }

  /** La instalación actual está incompleta y hay que repararla antes de arrancar el motor. */
  needsRepair(): boolean {
    return !!this.state.root && this.missingDeps(this.state.root).length > 0
  }

  private async fetchDeps(root: string, tag: string) {
    const raw = `https://raw.githubusercontent.com/${POB_REPO}/${tag}/`
    for (const f of this.missingDeps(root)) {
      const dest = join(root, 'src', f)
      const buf = await this.get(raw + 'src/' + f.split('/').map(encodeURIComponent).join('/'))
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, buf)
    }
  }

  /** Baja lo que le falta a la instalación actual. */
  private async repair(): Promise<EngineStatus> {
    this.set({ busy: true, error: null })
    await this.fetchDeps(this.state.root!, this.state.version!)
    return this.status()
  }

  /** Instala si falta o actualiza si hay versión nueva (como mucho cada 12 h, salvo force). Repara si está incompleta. */
  ensure(force = false): Promise<EngineStatus> {
    if (this.job) return this.job
    const cur = this.readCurrent()
    const broken = this.needsRepair()
    if (!force && !broken && this.state.root && cur && Date.now() - cur.checked < CHECK_EVERY_MS) return Promise.resolve(this.status())
    this.job = (broken && !force ? this.repair() : this.install())
      .catch((e) => {
        this.set({ error: e instanceof Error ? e.message : String(e) })
        return this.status()
      })
      .finally(() => {
        this.job = null
        this.set({ busy: false, progress: null })
      })
    return this.job
  }

  private async get(url: string): Promise<Buffer> {
    let last: unknown
    for (let i = 0; i < 3; i++) {
      try {
        const r = await fetch(url, { headers: { 'User-Agent': UA } })
        if (!r.ok) throw new Error(`HTTP ${r.status} en ${url}`)
        return Buffer.from(await r.arrayBuffer())
      } catch (e) {
        last = e
        await new Promise((res) => setTimeout(res, 800 * (i + 1)))
      }
    }
    throw last
  }

  private async latestTag(): Promise<string> {
    const r = await fetch(`https://api.github.com/repos/${POB_REPO}/releases/latest`, {
      headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json' },
    })
    if (!r.ok) throw new Error(tr('GitHub respondió {status}', { status: r.status }))
    const j = (await r.json()) as { tag_name?: string }
    if (!j.tag_name) throw new Error(tr('GitHub no devolvió la versión'))
    return j.tag_name
  }

  private async install(): Promise<EngineStatus> {
    this.set({ busy: true, error: null, progress: this.state.root ? null : 0 })
    let tag: string
    try {
      tag = await this.latestTag()
    } catch (e) {
      // Sin conexión pero con motor instalado: se sigue usando el que hay.
      if (this.state.root) return this.status()
      throw e
    }
    if (tag === this.state.version) {
      this.writeCurrent(tag)
      return this.status()
    }
    this.set({ progress: 0 })
    const raw = `https://raw.githubusercontent.com/${POB_REPO}/${tag}/`
    const manifest = parseManifest((await this.get(raw + 'manifest.xml')).toString('utf8'))
    const files = manifest.files.filter(wantedFile)
    if (!files.some((f) => f.name === 'Launch.lua')) throw new Error('El manifest de PoB no tiene el formato esperado')
    const tmp = join(this.base, tag + '.part')
    let done = 0
    const queue = [...files]
    const worker = async () => {
      for (let f = queue.shift(); f; f = queue.shift()) {
        const sub = f.part === 'runtime' ? 'runtime' : 'src'
        const dest = join(tmp, sub, f.name)
        const have = existsSync(dest) && sha1(readFileSync(dest)) === f.sha1
        if (!have) {
          const url = (manifest.sources[f.part] ?? '').replace('{branch}', tag) + f.name.split('/').map(encodeURIComponent).join('/')
          const buf = await this.get(url)
          // Los .lua de texto pueden llegar con otros finales de línea: se acepta si el hash no casa pero el archivo llegó.
          if (sha1(buf) !== f.sha1 && !/\.(lua|txt|json|xml)$/i.test(f.name)) throw new Error(tr('Archivo dañado: {name}', { name: f.name }))
          mkdirSync(dirname(dest), { recursive: true })
          writeFileSync(dest, buf)
        }
        done++
        if (done % 10 === 0 || done === files.length) this.set({ progress: done / files.length })
      }
    }
    await Promise.all(Array.from({ length: 12 }, worker))
    // HeadlessWrapper.lua (arranque sin ventana) no está en el manifest: viene del mismo tag.
    writeFileSync(join(tmp, 'src', 'HeadlessWrapper.lua'), await this.get(raw + 'src/HeadlessWrapper.lua'))
    // Y lo que él carga y tampoco está en el manifest (_SimpleGraphic.def.lua desde PoB2 0.24).
    await this.fetchDeps(tmp, tag)
    const final = join(this.base, tag)
    rmSync(final, { recursive: true, force: true })
    renameSync(tmp, final)
    this.writeCurrent(tag)
    const previous = this.state.version
    this.set({ version: tag, root: final, latest: tag })
    // Versiones viejas: se borran (si el proceso del motor aún las usa, se borrarán la próxima vez).
    for (const d of readdirSync(this.base)) {
      if (d !== tag && d !== 'current.json' && d !== previous) rmSync(join(this.base, d), { recursive: true, force: true })
    }
    return this.status()
  }
}

const sha1 = (b: Buffer) => createHash('sha1').update(b).digest('hex')
