// Carpetas de progresión del planificador de builds de PoE2 (archivos .build de Documents/My Games/Path of
// Exile 2/BuildPlanner). Una guía suele publicar varias versiones de la misma build (Acto 1, Acto 2…,
// endgame): aquí se agrupan en una carpeta, se ordenan y cada una dura hasta un nivel. Al pasar de ese
// nivel la app pregunta si cambiar a la siguiente. Puro y sin dependencias para poder testearlo.

/** Formato oficial (Version 1): https://www.pathofexile.com/developer/docs/game */
export type LevelInterval = number | [number, number]
export interface BuildFile {
  name: string
  author?: string
  link?: string
  description?: string
  ascendancy?: string
  passives?: (string | { id: string; level_interval?: LevelInterval; weapon_set?: number; additional_text?: string })[]
  skills?: (
    | string
    | {
        id: string
        level_interval?: LevelInterval
        additional_text?: string
        support_skills?: (string | { id: string; level_interval?: LevelInterval; additional_text?: string })[]
      }
  )[]
  inventory_slots?: { inventory_id: string; slot_x?: number; slot_y?: number; level_interval?: LevelInterval; unique_name?: string; additional_text?: string }[]
}

export interface PlanVersion {
  /** Nombre del archivo copiado en la carpeta de la app. */
  file: string
  /** Nombre del archivo en la carpeta del juego (para devolverlo). */
  original: string
  /** "ACT 1", "Early Endgame"… */
  label: string
  /** Hasta qué nivel se usa esta versión (al pasarlo se ofrece la siguiente). */
  untilLevel: number
  /** Nivel más alto al que empieza algo de esta versión (sirve para el valor por defecto). */
  maxStart: number
  passives: number
  skills: number
}

export interface BuildPlan {
  id: string
  /** Clave de agrupación (ver groupKey), para no importar dos veces la misma build. */
  key: string
  title: string
  author?: string
  link?: string
  ascendancy?: string
  versions: PlanVersion[]
  /** Versión que está ahora en la carpeta del juego. */
  active: number
  /** Personaje que sigue esta carpeta (si falta, se usa el primero que suba de nivel). */
  character?: string
  /** "Esperar por ahora": no se vuelve a preguntar hasta subir de este nivel. */
  snoozedAt?: number
  /** De dónde salieron las versiones: la carpeta del juego o archivos elegidos (p. ej. de Descargas). */
  source?: 'game' | 'files'
  /** Las versiones sueltas se quitaron de la carpeta del juego (están guardadas en la app). */
  originalsStored?: boolean
}

export interface PlanLibrary {
  /** Build que está en el juego y sigue el nivel del personaje (solo una a la vez). */
  activeId: string | null
  plans: BuildPlan[]
}

export interface PlanPrompt {
  planId: string
  title: string
  level: number
  from: string
  to: string
  toIndex: number
}

export interface PlansState {
  library: PlanLibrary
  dir: string
  /** Carpeta de la app con las versiones de cada build. */
  libDir: string
  dirExists: boolean
  prompt: PlanPrompt | null
}

export interface PlanPatch {
  title?: string
  character?: string | null
  untilLevels?: number[]
  /** Nuevo orden: índices de las versiones actuales. */
  order?: number[]
  resetLevels?: boolean
}

export interface VersionDetail {
  name: string
  description?: string
  passives: number
  skills: { id: string; name: string; from: number; supports: { id: string; name: string; from: number }[]; note?: string }[]
  items: { slot: string; from: number; unique?: string; text?: string }[]
}

const startOf = (li?: LevelInterval) => (li == null ? 1 : Array.isArray(li) ? li[0] : li)

/** Lee un .build (con o sin BOM). Devuelve null si no es un build válido. */
export function parseBuild(text: string): BuildFile | null {
  try {
    const d = JSON.parse(text.replace(/^﻿/, ''))
    return d && typeof d === 'object' && typeof d.name === 'string' ? (d as BuildFile) : null
  } catch {
    return null
  }
}

/** Nivel más alto al que empieza algo (pasiva, gema, asistencia u objeto) de la build. */
export function maxStartLevel(b: BuildFile): number {
  let m = 1
  const see = (li?: LevelInterval) => (m = Math.max(m, startOf(li)))
  for (const p of b.passives ?? []) if (typeof p !== 'string') see(p.level_interval)
  for (const s of b.skills ?? []) {
    if (typeof s === 'string') continue
    see(s.level_interval)
    for (const x of s.support_skills ?? []) if (typeof x !== 'string') see(x.level_interval)
  }
  for (const i of b.inventory_slots ?? []) see(i.level_interval)
  return Math.min(100, m)
}

/** "ACT 1 - [0.5.5] Grenades Gemling League" -> { label: "ACT 1", rest: "[0.5.5] Grenades Gemling League" }. */
export function splitName(name: string, fileName = ''): { label: string; rest: string } {
  const n = name.trim() || fileName.replace(/\.build$/i, '').trim()
  const i = n.indexOf(' - ')
  return i > 0 ? { label: n.slice(0, i).trim(), rest: n.slice(i + 3).trim() } : { label: n, rest: n }
}

/** Parte común del principio de varios textos, cortada en una palabra entera. */
export function commonTitle(names: string[]): string {
  if (!names.length) return ''
  if (names.length === 1) return names[0]
  let p = names[0]
  for (const n of names) while (!n.startsWith(p)) p = p.slice(0, -1)
  // Si el corte cae a mitad de palabra en alguno, se quita esa palabra a medias.
  if (names.some((n) => n.length > p.length && /\w/.test(n[p.length]) && /\w$/.test(p))) p = p.replace(/\s*\S*$/, '')
  return p.replace(/[\s\-–—:·|,]+$/, '').trim()
}

/** Etapa de una versión por su nombre (Acto 1 < … < Acto 6 < Interludios < endgame). null = no se sabe.
 *  Los interludios desaparecieron en la 1.0, pero siguen en builds de antes. */
export function stageRank(label: string): number | null {
  const l = label.toLowerCase()
  const act = /\b(?:act|acto)\s*(\d)/.exec(l)
  if (act) return 10 + Number(act[1])
  if (/interlud/.test(l)) return 20
  if (/campa(?:ign|ña)|level(?:l)?ing|league ?start/.test(l)) return 19
  if (/\bearly\b|inicio|temprano/.test(l)) return 30
  if (/\bmid\b|medio/.test(l)) return 31
  if (/\blate\b|avanzado/.test(l)) return 32
  if (/uber|pinnacle|\bbis\b|\bmax\b|final/.test(l)) return 33
  if (/end ?game|mapping|mapas/.test(l)) return 30.5
  return null
}

/** Etapa aproximada por nivel, para las versiones cuyo nombre no lo dice. */
function rankByLevel(level: number): number {
  if (level <= 16) return 11
  if (level <= 30) return 12
  if (level <= 45) return 13
  // 1.0: el acto 4 acaba hacia el nivel 52; los actos 5 y 6 (sin interludios) llegan hasta el endgame.
  if (level <= 52) return 14
  if (level <= 59) return 15
  if (level <= 65) return 16
  if (level <= 80) return 30
  return 32
}

interface Candidate {
  file: string
  build: BuildFile
}

/** Ordena las versiones y les pone el nivel hasta el que se usan por defecto. */
export function makeVersions(items: Candidate[]): PlanVersion[] {
  const vs = items.map(({ file, build }) => {
    const { label } = splitName(build.name, file)
    const maxStart = maxStartLevel(build)
    return {
      file,
      original: file,
      label,
      maxStart,
      untilLevel: 100,
      passives: build.passives?.length ?? 0,
      skills: build.skills?.length ?? 0,
    }
  })
  return defaultUntil(sortVersions(vs))
}

/** Niveles que dice el nombre de la versión: "lvl 15-23" -> {15, 23}, "Level 60+" -> {60}, "Nivel 1-14". */
export function labelLevels(label: string): { from: number; to?: number } | null {
  const m = /\b(?:lvl|lv|level|lvls|levels|nivel|niveles|niv)\.?\s*(\d{1,3})\s*(?:[-–—~]\s*(\d{1,3})|\+)?/i.exec(label)
  if (!m) return null
  const from = Number(m[1])
  const to = m[2] ? Number(m[2]) : undefined
  return from >= 1 && from <= 100 ? { from, to: to && to >= from && to <= 100 ? to : undefined } : null
}

/** Ordena las versiones por etapa: por el nombre (Acto 1… endgame, "lvl 15-23") o, si no lo dice, por los niveles del archivo. */
export function sortVersions(vs: PlanVersion[]): PlanVersion[] {
  const key = (v: PlanVersion) => {
    const lv = labelLevels(v.label)
    return { rank: stageRank(v.label) ?? rankByLevel(lv?.from ?? v.maxStart), level: lv?.from ?? v.maxStart }
  }
  return vs
    .map((v) => ({ v, k: key(v) }))
    .sort((a, b) => a.k.rank - b.k.rank || a.k.level - b.k.level || a.v.label.localeCompare(b.v.label))
    .map((x) => x.v)
}

/** Hasta qué nivel dura cada versión: el que diga su nombre ("lvl 15-23" -> 23) o su nivel más alto,
 *  siempre por encima de la anterior. La última, 100. */
export function defaultUntil(vs: PlanVersion[]): PlanVersion[] {
  let prev = 0
  return vs.map((v, i) => {
    if (i === vs.length - 1) return { ...v, untilLevel: 100 }
    const named = labelLevels(v.label)?.to
    const want = named ?? v.maxStart
    const until = want > prev ? want : Math.min(99, prev + 5)
    prev = until
    return { ...v, untilLevel: until }
  })
}

/** Clave para juntar versiones de la misma build: el enlace de la guía o, si no hay, autor + ascendencia. */
export function groupKey(b: BuildFile, file: string): string {
  if (b.link?.trim()) return 'link:' + b.link.trim().replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase()
  if (b.author?.trim()) return `author:${b.author.trim().toLowerCase()}|${(b.ascendancy ?? '').toLowerCase()}`
  return 'file:' + file.toLowerCase()
}

/** Título legible a partir del enlace: ".../builds/deadrabbit-grenades-gemling" -> "Deadrabbit Grenades Gemling". */
export function titleFromLink(link?: string): string {
  const slug = link?.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop() ?? ''
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ')
}

export interface PlanGroup {
  key: string
  title: string
  author?: string
  link?: string
  ascendancy?: string
  versions: PlanVersion[]
}

/** Agrupa los .build de una carpeta en builds con sus versiones ordenadas. */
export function groupBuilds(files: { file: string; text: string }[]): PlanGroup[] {
  const groups = new Map<string, Candidate[]>()
  for (const f of files) {
    const b = parseBuild(f.text)
    if (!b) continue
    const k = groupKey(b, f.file)
    groups.set(k, [...(groups.get(k) ?? []), { file: f.file, build: b }])
  }
  return [...groups.entries()].map(([key, items]) => {
    const first = items[0].build
    const rests = items.map((c) => splitName(c.build.name, c.file).rest)
    let title = commonTitle(rests)
    if (title.length < 4) title = titleFromLink(first.link) || rests[0]
    return { key, title, author: first.author, link: first.link, ascendancy: first.ascendancy, versions: makeVersions(items) }
  })
}

/** Versión que toca a un nivel: la primera cuyo nivel máximo no se ha pasado. */
export function versionForLevel(vs: PlanVersion[], level: number): number {
  const i = vs.findIndex((v) => level <= v.untilLevel)
  return i < 0 ? Math.max(0, vs.length - 1) : i
}

/** ¿Hay que preguntar si pasar a la siguiente versión al llegar a este nivel? */
export function promptFor(plan: BuildPlan, level: number, character?: string): PlanPrompt | null {
  if (plan.character && character && plan.character !== character) return null
  const cur = plan.versions[plan.active]
  const next = plan.versions[plan.active + 1]
  if (!cur || !next || level <= cur.untilLevel) return null
  if (plan.snoozedAt != null && level <= plan.snoozedAt) return null
  return { planId: plan.id, title: plan.title, level, from: cur.label, to: next.label, toIndex: plan.active + 1 }
}

/** Nombre del archivo que la app mantiene en la carpeta del juego con la versión activa. */
export function managedFileName(title: string): string {
  const safe = title.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
  return `PoE Totally Tool - ${safe || 'Build'}.build`
}

/** Prefijos de los archivos que mantiene la app en la carpeta del juego (el de antes de cambiar de nombre, también). */
export const MANAGED_PREFIXES = ['PoE Totally Tool - ', 'PoE Companion - ']
/** Nombre que tenía el archivo antes de la 0.9 (PoE Companion). */
export const legacyManagedFileName = (title: string) => managedFileName(title).replace(/^PoE Totally Tool - /, 'PoE Companion - ')

/** Nombre legible de una gema a partir de su id: "Metadata/Items/Gems/SupportGemPrimalArmamentTwo" -> "Primal Armament II". */
export function gemNameFromId(id: string): string {
  const base = id.split('/').pop() ?? id
  const s = base.replace(/^(?:Skill|Support)Gem/, '')
  const roman: Record<string, string> = { Two: 'II', Three: 'III', Four: 'IV' }
  const m = /(Two|Three|Four)$/.exec(s)
  const core = (m ? s.slice(0, -m[1].length) : s).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
  const words = core.replace(/^Ascendancy /, '').split(' ').map((w, i) => (i > 0 && SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w))
  return m ? `${words.join(' ')} ${roman[m[1]]}` : words.join(' ')
}
const SMALL = new Set(['of', 'the', 'and', 'to', 'a', 'in', 'on', 'for'])

/** Última parte del id de una gema, para buscarla en la lista de PoB (los .build usan "Gem/" o "Gems/"). */
export const gemKey = (id: string) => (id.split('/').pop() ?? id).toLowerCase()
