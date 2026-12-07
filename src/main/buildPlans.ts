// Carpetas de progresión de builds (ver shared/buildPlan). Las versiones se copian a la carpeta de la app y
// en la carpeta del planificador del juego se deja UN archivo ("PoE Totally Tool - <build>.build") con la
// versión activa: en el juego se elige una vez y la app cambia su contenido al pasar de versión.
// Los archivos sueltos del juego solo se quitan si el usuario lo pide, y se pueden devolver.
import { app, dialog, shell, type BrowserWindow, type OpenDialogOptions } from 'electron'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  defaultUntil,
  sortVersions,
  gemNameFromId,
  groupBuilds,
  managedFileName,
  legacyManagedFileName,
  MANAGED_PREFIXES,
  parseBuild,
  promptFor,
  versionForLevel,
  type BuildPlan,
  type LevelInterval,
  type PlanGroup,
  type PlanLibrary,
  type PlanPrompt,
  type PlanPatch,
  type PlansState,
  type VersionDetail,
} from '../shared/buildPlan'
export type { PlanPatch, PlansState, VersionDetail }
import { tr } from '../shared/i18n'
import { buildFileName, pobToBuild } from '../shared/buildExport'
import PASSIVE_IDS from '../shared/data/passive-ids.json'

export const plannerDir = () => join(app.getPath('documents'), 'My Games', 'Path of Exile 2', 'BuildPlanner')
const libDir = () => join(app.getPath('userData'), 'buildplans')
const libFile = () => join(libDir(), 'plans.json')
const planDir = (id: string) => join(libDir(), id)

let lib: PlanLibrary | null = null
let pending: PlanPrompt | null = null
let notify: (channel: string, payload: unknown) => void = () => {}

export function initBuildPlans(broadcast: (channel: string, payload: unknown) => void) {
  notify = broadcast
}

/** Lee la lista de builds. Si el archivo no existe, la lista está vacía. Si no se puede leer (otro programa
 *  lo tiene abierto, p. ej. el antivirus), se reintenta y, si sigue fallando, se avisa: nunca se da por vacía,
 *  porque guardar después sobre ella borraría las builds. */
function load(): PlanLibrary {
  if (lib) return lib
  let last = ''
  for (let i = 0; i < 5; i++) {
    try {
      const d = JSON.parse(readFileSync(libFile(), 'utf8').replace(/^\uFEFF/, '')) as PlanLibrary
      if (!d || !Array.isArray(d.plans)) throw new Error('plans.json')
      lib = { activeId: d.activeId ?? null, plans: d.plans }
      return lib
    } catch (e) {
      if ((e as NodeJS.ErrnoException)?.code === 'ENOENT') return (lib = { activeId: null, plans: [] })
      last = (e as Error)?.message ?? String(e)
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120)
    }
  }
  console.error('buildplans: no se pudo leer plans.json:', last)
  throw new Error(tr('No se pudo leer la lista de builds ({e}). Vuelve a abrir esta pestaña.', { e: last }))
}

function save(next: PlanLibrary): PlanLibrary {
  lib = next
  mkdirSync(libDir(), { recursive: true })
  writeFileSync(libFile() + '.tmp', JSON.stringify(next, null, 2), 'utf8')
  renameSync(libFile() + '.tmp', libFile())
  notify('plans:changed', state())
  return next
}

function writeAtomic(path: string, data: Buffer) {
  writeFileSync(path + '.tmp', data)
  renameSync(path + '.tmp', path)
}

const getPlan = (id: string) => {
  const p = load().plans.find((x) => x.id === id)
  if (!p) throw new Error(tr('No se encuentra esa build.'))
  return p
}
const patchPlan = (id: string, f: (p: BuildPlan) => BuildPlan) =>
  save({ ...load(), plans: load().plans.map((p) => (p.id === id ? f(p) : p)) })

export const state = (): PlansState => ({ library: load(), dir: plannerDir(), libDir: libDir(), dirExists: existsSync(plannerDir()), prompt: pending })

/** Builds que hay en la carpeta del juego (sin el archivo que mantiene la app). */
export function scan(): (PlanGroup & { imported: boolean })[] {
  const dir = plannerDir()
  if (!existsSync(dir)) return []
  const files = readdirSync(dir)
    .filter((f) => /\.build$/i.test(f) && !MANAGED_PREFIXES.some((p) => f.startsWith(p)))
    .map((file) => ({ file, text: readFileSync(join(dir, file), 'utf8') }))
  const keys = new Set(load().plans.map((p) => p.key))
  return groupBuilds(files).map((g) => ({ ...g, imported: keys.has(g.key) }))
}

const managedPath = (p: BuildPlan) => join(plannerDir(), managedFileName(p.title))

/** Pone la versión activa en la carpeta del juego, solo si es la build que está en el juego. */
function install(p: BuildPlan) {
  const v = p.versions[p.active]
  if (!v || load().activeId !== p.id) return
  mkdirSync(plannerDir(), { recursive: true })
  writeAtomic(managedPath(p), readFileSync(join(planDir(p.id), v.file)))
  rmSync(join(plannerDir(), legacyManagedFileName(p.title)), { force: true })
}
const uninstall = (p: BuildPlan) => {
  rmSync(managedPath(p), { force: true })
  rmSync(join(plannerDir(), legacyManagedFileName(p.title)), { force: true })
}

/** Crea la carpeta de una build a partir de sus versiones (copiadas a la carpeta de la app). */
function addPlan(g: PlanGroup, src: (file: string) => string, source: 'game' | 'files', level?: number, character?: string): string {
  const id = randomUUID().slice(0, 8)
  mkdirSync(planDir(id), { recursive: true })
  for (const v of g.versions) copyFileSync(src(v.original), join(planDir(id), v.file))
  const plan: BuildPlan = {
    id,
    key: g.key,
    title: g.title,
    author: g.author,
    link: g.link,
    ascendancy: g.ascendancy,
    versions: g.versions,
    active: level ? versionForLevel(g.versions, level) : 0,
    character: character || undefined,
    source,
  }
  const cur = load()
  // La primera build va directa al juego; las demás esperan a que la elijas ("Poner en el juego").
  save({ activeId: cur.activeId ?? id, plans: [...cur.plans, plan] })
  install(plan)
  return id
}

/** Crea la carpeta de una build de la carpeta del juego. Las versiones sueltas se guardan en la app
 *  (se pueden devolver), así en el juego queda una sola build que se va cambiando. */
export function create(key: string, level?: number, character?: string): PlansState {
  const g = scan().find((x) => x.key === key)
  if (!g) throw new Error(tr('Esa build ya no está en la carpeta del juego.'))
  const id = addPlan(g, (f) => join(plannerDir(), f), 'game', level, character)
  return storeOriginals(id)
}

/** Añade builds desde archivos .build elegidos por el usuario (por ejemplo, de Descargas). */
export async function importFiles(win: BrowserWindow | null, level?: number, character?: string) {
  const opts: OpenDialogOptions = {
    title: tr('Elige las versiones de la build (.build)'),
    defaultPath: app.getPath('downloads'),
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Path of Exile 2 Build', extensions: ['build'] }],
  }
  const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  if (r.canceled || !r.filePaths.length) return { state: state(), added: 0, skipped: 0 }
  const byName = new Map(r.filePaths.map((p) => [basename(p), p]))
  const groups = groupBuilds([...byName].map(([file, path]) => ({ file, text: readFileSync(path, 'utf8') })))
  const known = new Set(load().plans.map((p) => p.key))
  let added = 0
  for (const g of groups) {
    if (known.has(g.key)) continue
    const fromGame = dirname(byName.get(g.versions[0].original)!).toLowerCase() === plannerDir().toLowerCase()
    const id = addPlan(g, (f) => byName.get(f)!, fromGame ? 'game' : 'files', level, character)
    if (fromGame) storeOriginals(id)
    added++
  }
  return { state: state(), added, skipped: groups.length - added }
}

/** Cambia la versión activa (la escribe en la carpeta del juego si es la build que está en el juego). */
export function setVersion(id: string, index: number): PlansState {
  const p = getPlan(id)
  if (!p.versions[index]) return state()
  const next = { ...p, active: index, snoozedAt: undefined }
  patchPlan(id, () => next)
  install(next)
  if (pending?.planId === id) clearPrompt()
  return state()
}

export function update(id: string, patch: PlanPatch): PlansState {
  const p = getPlan(id)
  let next: BuildPlan = { ...p }
  if (patch.title?.trim()) {
    next.title = patch.title.trim()
    if (managedFileName(next.title) !== managedFileName(p.title)) uninstall(p)
  }
  if (patch.character !== undefined) next.character = patch.character?.trim() || undefined
  if (patch.order && patch.order.length === p.versions.length) {
    const activeFile = p.versions[p.active].file
    next.versions = patch.order.map((i) => p.versions[i]).filter(Boolean)
    next.active = Math.max(0, next.versions.findIndex((v) => v.file === activeFile))
  }
  if (patch.untilLevels) {
    next.versions = next.versions.map((v, i) => ({ ...v, untilLevel: Math.min(100, Math.max(1, Math.round(patch.untilLevels![i] ?? v.untilLevel))) }))
  }
  if (patch.resetLevels) {
    // Orden y niveles por defecto: la versión que está puesta sigue siendo la misma.
    const activeFile = next.versions[next.active]?.file
    next.versions = defaultUntil(sortVersions(next.versions))
    next.active = Math.max(0, next.versions.findIndex((v) => v.file === activeFile))
  }
  next.snoozedAt = undefined
  patchPlan(id, () => next)
  install(next)
  return state()
}

/** Qué build está en el juego y sigue el nivel del personaje (null = ninguna). Solo hay una a la vez:
 *  al cambiarla se quita del juego la anterior. */
export function track(id: string | null): PlansState {
  for (const p of load().plans) if (p.id !== id) uninstall(p)
  save({ ...load(), activeId: id })
  if (id) install(getPlan(id))
  if (pending && pending.planId !== id) clearPrompt()
  return state()
}

/** Quita de la carpeta del juego las versiones sueltas (ya están copiadas en la app). */
export function storeOriginals(id: string): PlansState {
  const p = getPlan(id)
  for (const v of p.versions) {
    const src = join(plannerDir(), v.original)
    const copy = join(planDir(id), v.file)
    if (existsSync(src) && existsSync(copy) && readFileSync(src).equals(readFileSync(copy))) unlinkSync(src)
  }
  patchPlan(id, (x) => ({ ...x, originalsStored: true }))
  return state()
}

/** Devuelve las versiones sueltas a la carpeta del juego (sin pisar archivos que ya estén). */
export function restoreOriginals(id: string): PlansState {
  const p = getPlan(id)
  mkdirSync(plannerDir(), { recursive: true })
  for (const v of p.versions) {
    const dst = join(plannerDir(), v.original)
    if (!existsSync(dst)) copyFileSync(join(planDir(id), v.file), dst)
  }
  patchPlan(id, (x) => ({ ...x, originalsStored: false }))
  return state()
}

/** Borra la carpeta de la app: devuelve antes al juego las versiones que se sacaron de él y quita el archivo que mantenía la app. */
export function remove(id: string): PlansState {
  const p = getPlan(id)
  if (p.originalsStored) restoreOriginals(id)
  uninstall(p)
  rmSync(planDir(id), { recursive: true, force: true })
  const cur = load()
  if (pending?.planId === id) clearPrompt()
  save({ activeId: cur.activeId === id ? null : cur.activeId, plans: cur.plans.filter((x) => x.id !== id) })
  return state()
}

/** Carpeta donde la app guarda las builds (las versiones de cada una y la lista). */
export function openLibrary() {
  mkdirSync(libDir(), { recursive: true })
  return shell.openPath(libDir())
}

export function openFolder() {
  mkdirSync(plannerDir(), { recursive: true })
  return shell.openPath(plannerDir())
}


const fromOf = (li?: LevelInterval) => (li == null ? 1 : Array.isArray(li) ? li[0] : li)

/** Lo que trae una versión: gemas con sus asistencias y objetos, con el nivel al que empiezan. */
export function detail(id: string, index: number): VersionDetail | null {
  const p = getPlan(id)
  const v = p.versions[index]
  if (!v) return null
  const b = parseBuild(readFileSync(join(planDir(id), v.file), 'utf8'))
  if (!b) return null
  return {
    name: b.name,
    description: b.description,
    passives: b.passives?.length ?? 0,
    skills: (b.skills ?? []).map((s) =>
      typeof s === 'string'
        ? { id: s, name: gemNameFromId(s), from: 1, supports: [] }
        : {
            id: s.id,
            name: gemNameFromId(s.id),
            from: fromOf(s.level_interval),
            note: s.additional_text,
            supports: (s.support_skills ?? []).map((x) => (typeof x === 'string' ? { id: x, name: gemNameFromId(x), from: 1 } : { id: x.id, name: gemNameFromId(x.id), from: fromOf(x.level_interval) })),
          },
    ),
    items: (b.inventory_slots ?? []).map((i) => ({ slot: i.inventory_id, from: fromOf(i.level_interval), unique: i.unique_name, text: i.additional_text })),
  }
}

/** Guarda una build de PoB como .build en la carpeta del planificador del juego ("PoB - <nombre>.build"). */
export function exportPob(xml: string, name: string, link?: string) {
  const { build, skipped } = pobToBuild(xml, { name, link, passiveIds: PASSIVE_IDS as Record<string, string> })
  if (!build.passives?.length && !build.skills?.length) throw new Error(tr('Esta build no tiene árbol ni gemas que exportar.'))
  const file = buildFileName('PoB - ' + name)
  const path = join(plannerDir(), file)
  const existed = existsSync(path)
  mkdirSync(plannerDir(), { recursive: true })
  writeAtomic(path, Buffer.from(JSON.stringify(build, null, 2), 'utf8'))
  return { file: file.replace(/\.build$/, ''), existed, skipped, passives: build.passives?.length ?? 0, skills: build.skills?.length ?? 0, items: build.inventory_slots?.length ?? 0 }
}

function clearPrompt() {
  pending = null
  notify('plans:prompt', null)
}

/** Subida de nivel (de Client.txt): si se pasó el nivel de la versión activa, se pregunta. */
export function onLevel(level: number, character?: string) {
  const cur = load()
  const p = cur.plans.find((x) => x.id === cur.activeId)
  if (!p) return
  if (!p.character && character) patchPlan(p.id, (x) => ({ ...x, character }))
  const ask = promptFor(getPlan(p.id), level, character)
  if (!ask) return
  pending = ask
  notify('plans:prompt', ask)
}

/** Respuesta al aviso: pasar a la siguiente versión o esperar hasta el próximo nivel. */
export function answer(accept: boolean): PlansState {
  const ask = pending
  if (!ask) return state()
  if (accept) setVersion(ask.planId, ask.toIndex)
  else patchPlan(ask.planId, (x) => ({ ...x, snoozedAt: ask.level }))
  clearPrompt()
  return state()
}
