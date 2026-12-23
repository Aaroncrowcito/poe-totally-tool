// Servicio de Path of Building en el proceso principal: descarga el motor, arranca el
// proceso aparte y le pasa las peticiones de la interfaz (resumen de builds y comparar objetos).
import { utilityProcess, type UtilityProcess } from 'electron'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import bridgeSrc from './bridge.lua?raw'
import { PobEngine } from './engine'
import { decodeBuildCode, describeXml, siteDownload } from './codes'
import type { PobCalcs, PobWhatIf, PobUniqueAdvice, PobRuneOptions, PobGemInsights, PobClassInfo, PobConfigSection, PobEditOp, PobEditResult, PobEngineStatus, PobGemInfo, PobItemCompare, PobKpi, PobNodePreview, PobRecommend, PobSummary, PobTreeGeometry } from '../../shared/pob'
import type { RuneData } from '../../shared/augments'
import type { CraftData } from '../../shared/craft'
import type { PlanSet } from '../../shared/gemPlan'
import { tr } from '../../shared/i18n'

const UA = 'poe-totally-tool (open-source overlay, not affiliated with GGG)'
/** Minutos sin usar el motor antes de cerrarlo. */
const IDLE_MS = 10 * 60_000

export class PobService {
  readonly engine: PobEngine
  private proc: UtilityProcess | null = null
  private procRoot: string | null = null
  private booting: Promise<void> | null = null
  private seq = 0
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>()
  /** Hash del XML cargado ahora mismo en el motor. */
  private loaded: string | null = null
  private summaries = new Map<string, PobSummary>()
  private chain: Promise<unknown> = Promise.resolve()
  /** Última vez que se usó el motor: si pasa un rato sin usarse, se cierra y libera su memoria. */
  private lastUse = 0
  private idleTimer: ReturnType<typeof setInterval> | null = null

  constructor(userData: string, onStatus: (s: PobEngineStatus) => void) {
    this.engine = new PobEngine(join(userData, 'pob-engine'), onStatus)
  }

  status() {
    return this.engine.status()
  }

  /** Instala o actualiza el motor. */
  install(force = false) {
    return this.engine.ensure(force)
  }

  private send<T>(msg: Record<string, unknown>): Promise<T> {
    const id = ++this.seq
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.proc!.postMessage({ ...msg, id })
    })
  }

  private async start() {
    let st = this.engine.status()
    if (!st.root || this.engine.needsRepair()) st = await this.engine.ensure()
    if (!st.root) throw new Error(st.error ?? tr('El motor de Path of Building no está instalado.'))
    // Si se actualizó el motor, se reinicia el proceso con la versión nueva.
    if (this.proc && this.procRoot === st.root) return this.booting!
    this.stop()
    const proc = utilityProcess.fork(join(__dirname, 'pobProcess.js'), [], { serviceName: 'PoE Totally Tool - Path of Building', stdio: 'ignore' })
    this.proc = proc
    this.procRoot = st.root
    proc.on('message', (m: { id: number; ok: boolean; result?: unknown; error?: string }) => {
      const p = this.pending.get(m.id)
      if (!p) return
      this.pending.delete(m.id)
      if (m.ok) p.resolve(m.result)
      else p.reject(new Error(m.error ?? 'Error del motor'))
    })
    proc.on('exit', () => {
      if (this.proc !== proc) return
      this.proc = null
      this.booting = null
      this.loaded = null
      for (const p of this.pending.values()) p.reject(new Error(tr('El motor de Path of Building se cerró inesperadamente.')))
      this.pending.clear()
    })
    this.booting = this.send<void>({ type: 'boot', root: st.root, bridge: bridgeSrc })
    // Si el arranque falla, se cierra el proceso para que el siguiente intento empiece de cero.
    this.booting.catch(() => {
      if (this.proc === proc) this.stop()
    })
    this.watchIdle()
    return this.booting
  }

  /** Cierra el motor tras IDLE_MS sin uso (unos 500 MB). Se vuelve a arrancar solo al pedirle algo. */
  private watchIdle() {
    if (this.idleTimer) return
    this.idleTimer = setInterval(() => {
      if (!this.proc) return
      if (this.pending.size || Date.now() - this.lastUse < IDLE_MS) return
      this.stop()
    }, 60_000)
    this.idleTimer.unref?.()
  }

  stop() {
    this.proc?.kill()
    this.proc = null
    this.booting = null
    this.loaded = null
  }

  /** Las tareas del motor van de una en una: solo tiene una build cargada a la vez. */
  private queue<T>(task: () => Promise<T>): Promise<T> {
    const p = this.chain.then(task, task)
    this.chain = p.catch(() => undefined)
    return p
  }

  private async raw<T>(fn: string, args: unknown): Promise<T> {
    this.lastUse = Date.now()
    await this.start()
    try {
      return await this.send<T>({ type: 'call', fn, args })
    } finally {
      this.lastUse = Date.now()
    }
  }

  /** Carga la build en el motor si no es la que ya está cargada (dentro de la cola). */
  private async loadNow(xml: string): Promise<PobSummary> {
    const h = hash(xml)
    const cached = this.summaries.get(h)
    if (cached && this.loaded === h && this.proc) return cached
    const s = await this.raw<PobSummary>('load', { xml })
    this.loaded = h
    this.summaries.set(h, s)
    if (this.summaries.size > 20) this.summaries.delete(this.summaries.keys().next().value!)
    return s
  }

  /** Resumen de una build (stats, objetos, gemas y árbol). */
  summary(xml: string): Promise<PobSummary> {
    const cached = this.summaries.get(hash(xml))
    return cached ? Promise.resolve(cached) : this.queue(() => this.loadNow(xml))
  }

  /** Prueba un objeto copiado (texto del juego) en la build y devuelve cuánto cambia cada stat. */
  compareItem(xml: string, itemText: string): Promise<PobItemCompare> {
    return this.queue(async () => {
      await this.loadNow(xml)
      return this.raw<PobItemCompare>('compareItem', { raw: itemText.replace(/\r\n/g, '\n') })
    })
  }

  /** Qué comprar para subir un KPI: mods que más aportan por hueco y objetos de la guía. */
  private recos = new Map<string, Promise<PobRecommend>>()
  recommend(xml: string, kpi: PobKpi, guideItems: { slot: string; raw: string }[]): Promise<PobRecommend> {
    const key = createHash('sha1').update(xml).update(kpi).update(JSON.stringify(guideItems)).digest('hex')
    let p = this.recos.get(key)
    if (!p) {
      p = this.queue(async () => {
        await this.loadNow(xml)
        return this.raw<PobRecommend>('recommend', { kpi, guideItems })
      })
      p.catch(() => this.recos.delete(key))
      if (this.recos.size > 30) this.recos.clear()
      this.recos.set(key, p)
    }
    return p
  }

  /** Ganancia del KPI de cada objeto (texto) puesto en un hueco; false si no se pudo leer. */
  scoreItems(xml: string, kpi: PobKpi, slot: string, items: string[]): Promise<(number | false)[]> {
    return this.queue(async () => {
      await this.loadNow(xml)
      const r = await this.raw<(number | false)[] | Record<string, number | false>>('scoreItems', { kpi, slot, items })
      return Array.isArray(r) ? r : items.map((_, i) => r[String(i + 1)] ?? false)
    })
  }

  private gemPlans = new Map<string, Promise<PlanSet[]>>()
  /** Gemas de cada skill set de la build, con su tier (para el plan de gemas del leveo). */
  gemPlan(xml: string): Promise<PlanSet[]> {
    const h = hash(xml)
    let p = this.gemPlans.get(h)
    if (!p) {
      p = this.queue(async () => {
        await this.loadNow(xml)
        const r = await this.raw<PlanSet[] | Record<string, PlanSet>>('gemPlan', {})
        return Array.isArray(r) ? r : Object.values(r)
      })
      p.catch(() => this.gemPlans.delete(h))
      if (this.gemPlans.size > 10) this.gemPlans.clear()
      this.gemPlans.set(h, p)
    }
    return p
  }

  private craft: Promise<CraftData> | null = null
  /** Mods, bases y esencias para el simulador de crafteo (no necesita build). */
  craftData(): Promise<CraftData> {
    if (!this.craft) {
      this.craft = this.queue(() => this.raw<CraftData>('craftData', {}))
      this.craft.catch(() => (this.craft = null))
    }
    return this.craft
  }

  private runes: Promise<RuneData[]> | null = null
  /** Runas y núcleos con lo que dan en cada tipo de objeto (no necesita build). */
  runeList(): Promise<RuneData[]> {
    if (!this.runes) {
      this.runes = this.queue(() => this.raw<RuneData[]>('runeList', {}))
      this.runes.catch(() => (this.runes = null))
    }
    return this.runes
  }

  private trees = new Map<string, Promise<PobTreeGeometry>>()
  /** Geometría del árbol de pasivas (igual para todas las builds de una versión del árbol). */
  treeGeometry(xml: string, version: string): Promise<PobTreeGeometry> {
    let p = this.trees.get(version)
    if (!p) {
      p = this.queue(async () => {
        await this.loadNow(xml)
        return this.raw<PobTreeGeometry>('treeGeometry', {})
      })
      p.catch(() => this.trees.delete(version))
      this.trees.set(version, p)
    }
    return p
  }

  /** El motor ya tiene cargada la build `xml` con este resumen (tras editarla o crearla). */
  private remember(r: PobEditResult) {
    const h = hash(r.xml)
    this.loaded = h
    this.summaries.set(h, r.summary)
    if (this.summaries.size > 20) this.summaries.delete(this.summaries.keys().next().value!)
    return r
  }

  /** Aplica cambios a la build y devuelve el XML nuevo y su resumen. */
  edit(xml: string, ops: PobEditOp[]): Promise<PobEditResult> {
    return this.queue(async () => {
      await this.loadNow(xml)
      try {
        return this.remember(await this.raw<PobEditResult>('edit', { ops }))
      } catch (e) {
        // La build del motor pudo quedar a medias: se vuelve a cargar la buena la próxima vez.
        this.loaded = null
        throw e
      }
    })
  }

  /** Build nueva vacía de una clase. */
  blank(className: string, ascendancy?: string, level?: number): Promise<PobEditResult> {
    return this.queue(async () => this.remember(await this.raw<PobEditResult>('blank', { className, ascendancy, level })))
  }

  /** Qué cambia al asignar o quitar un nodo del árbol. */
  nodePreview(xml: string, id: number, mode = 0): Promise<PobNodePreview> {
    return this.queue(async () => {
      await this.loadNow(xml)
      return this.raw<PobNodePreview>('nodePreview', { id, mode })
    })
  }

  /** Únicos que caben en un hueco y cuánto cambian la build. */
  private uniques = new Map<string, Promise<PobUniqueAdvice[]>>()
  uniqueAdvisor(xml: string, slot: string): Promise<PobUniqueAdvice[]> {
    const key = hash(xml) + '|' + slot
    let p = this.uniques.get(key)
    if (!p) {
      p = this.queue(async () => {
        await this.loadNow(xml)
        const r = await this.raw<PobUniqueAdvice[] | Record<string, PobUniqueAdvice>>('uniqueAdvisor', { slot })
        return (Array.isArray(r) ? r : Object.values(r)).map((u) => ({ ...u, lines: Array.isArray(u.lines) ? u.lines : Object.values(u.lines ?? {}) }))
      })
      p.catch(() => this.uniques.delete(key))
      this.uniques.set(key, p)
      if (this.uniques.size > 30) this.uniques.delete(this.uniques.keys().next().value!)
    }
    return p
  }

  /** Runas que caben en el objeto de un hueco y lo que aporta cada una en el engarce `index`. */
  runeOptions(xml: string, slot: string, index: number): Promise<PobRuneOptions> {
    return this.queue(async () => {
      await this.loadNow(xml)
      const r = await this.raw<PobRuneOptions>('runeOptions', { slot, index })
      const arr = <T,>(x: T[] | Record<string, T> | undefined): T[] => (Array.isArray(x) ? x : Object.values(x ?? {}))
      return { ...r, runes: arr(r.runes), options: arr(r.options).map((o) => ({ ...o, lines: arr(o.lines) })) }
    })
  }

  /** DPS de cada grupo de gemas y aporte de cada soporte. */
  private insights = new Map<string, Promise<PobGemInsights>>()
  gemInsights(xml: string): Promise<PobGemInsights> {
    const h = hash(xml)
    let p = this.insights.get(h)
    if (!p) {
      p = this.queue(async () => {
        await this.loadNow(xml)
        const r = await this.raw<PobGemInsights>('gemInsights', {})
        const arr = <T,>(x: T[] | Record<string, T> | undefined): T[] => (Array.isArray(x) ? x : Object.values(x ?? {}))
        return { groups: arr(r.groups), supports: arr(r.supports).map((s) => ({ ...s, list: arr(s.list) })) }
      })
      p.catch(() => this.insights.delete(h))
      this.insights.set(h, p)
      if (this.insights.size > 10) this.insights.delete(this.insights.keys().next().value!)
    }
    return p
  }

  /** Desglose de la build para la pestaña Cálculos. */
  calcs(xml: string): Promise<PobCalcs> {
    return this.queue(async () => {
      await this.loadNow(xml)
      const r = await this.raw<PobCalcs>('calcs', {})
      const arr = <T,>(x: T[] | Record<string, T> | undefined): T[] => (Array.isArray(x) ? x : Object.values(x ?? {}))
      return {
        ...r,
        damage: { ...r.damage, types: arr(r.damage.types) },
        stats: arr(r.stats).map((s) => ({ ...s, sources: arr(s.sources) })),
        unparsed: { ...r.unparsed, bad: arr(r.unparsed.bad) },
      }
    })
  }

  /** Curvas de nivel y escenarios "¿y si…?" (el motor vuelve a dejar la build como estaba). */
  private whatIfs = new Map<string, Promise<PobWhatIf>>()
  whatIf(xml: string): Promise<PobWhatIf> {
    const h = hash(xml)
    let p = this.whatIfs.get(h)
    if (!p) {
      p = this.queue(async () => {
        await this.loadNow(xml)
        const r = await this.raw<PobWhatIf>('whatIf', {})
        const arr = <T,>(x: T[] | Record<string, T> | undefined): T[] => (Array.isArray(x) ? x : Object.values(x ?? {}))
        return { ...r, gem: arr(r.gem), char: arr(r.char), scenarios: arr(r.scenarios) }
      })
      p.catch(() => this.whatIfs.delete(h))
      this.whatIfs.set(h, p)
      if (this.whatIfs.size > 10) this.whatIfs.delete(this.whatIfs.keys().next().value!)
    }
    return p
  }

  /** Opciones de configuración (jefe, condiciones, cargas…) que afectan a la build. */
  configOptions(xml: string): Promise<PobConfigSection[]> {
    return this.queue(async () => {
      await this.loadNow(xml)
      const r = await this.raw<PobConfigSection[] | Record<string, PobConfigSection>>('configOptions', {})
      const list = Array.isArray(r) ? r : Object.values(r)
      return list.map((sec) => ({ ...sec, options: Array.isArray(sec.options) ? sec.options : Object.values(sec.options ?? {}) }))
    })
  }

  private gems: Promise<PobGemInfo[]> | null = null
  /** Todas las gemas (para el buscador del editor). */
  gemList(): Promise<PobGemInfo[]> {
    if (!this.gems) {
      this.gems = this.queue(async () => {
        await this.start()
        const r = await this.raw<PobGemInfo[] | Record<string, PobGemInfo>>('gemList', {})
        return Array.isArray(r) ? r : Object.values(r)
      })
      this.gems.catch(() => (this.gems = null))
    }
    return this.gems
  }

  private classList: Promise<PobClassInfo[]> | null = null
  classes(): Promise<PobClassInfo[]> {
    if (!this.classList) {
      this.classList = this.queue(async () => {
        await this.start()
        const r = await this.raw<PobClassInfo[] | Record<string, PobClassInfo>>('classes', {})
        return (Array.isArray(r) ? r : Object.values(r)).map((c) => ({ ...c, ascendancies: Array.isArray(c.ascendancies) ? c.ascendancies : Object.values(c.ascendancies ?? {}) }))
      })
      this.classList.catch(() => (this.classList = null))
    }
    return this.classList
  }

  /** Código, enlace (pobb.in, poe.ninja, maxroll…) o XML -> XML de la build. */
  async resolve(input: string): Promise<{ xml: string; label: string; source: string }> {
    const t = input.trim()
    if (!t) throw new Error(tr('Pega un código o un enlace de Path of Building.'))
    if (t.startsWith('<')) {
      if (!/<PathOfBuilding/i.test(t)) throw new Error('El XML no es una build de Path of Building.')
      return { xml: t, label: describeXml(t), source: 'XML' }
    }
    const site = siteDownload(t)
    if (site) {
      const r = await fetch(site.url, { headers: { 'User-Agent': UA } })
      if (!r.ok) throw new Error(tr('{site} respondió {status}. ¿El enlace es correcto?', { site: site.label, status: r.status }))
      const xml = decodeBuildCode(await r.text())
      return { xml, label: describeXml(xml), source: t }
    }
    if (/^https?:\/\//i.test(t)) throw new Error('No conozco esa web. Usa pobb.in, poe.ninja, maxroll, poe2db, pastebin o el código de PoB.')
    const xml = decodeBuildCode(t)
    return { xml, label: describeXml(xml), source: tr('Código de PoB') }
  }
}

const hash = (s: string) => createHash('sha1').update(s).digest('hex')
