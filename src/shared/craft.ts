// Motor del simulador de crafteo de PoE2.
// Los datos (mods, bases, esencias) salen del motor de Path of Building (Data/ModItem.lua, ModVeiled.lua,
// Bases/*.lua, Essence.lua) vía src/main/pob/bridge.lua -> api.craftData. Las reglas de cada orbe y omen
// siguen las descripciones del juego (CurrencyItems.dat). Los pesos reales de aparición no están en los
// archivos del juego (todos valen 1), así que cada mod posible tiene la misma probabilidad.

import type { ParsedItem } from './itemParser'
import { gname, tr } from './i18n'

export interface CraftMod {
  id: string
  /** P = prefijo, S = sufijo */
  t: 'P' | 'S'
  affix?: string
  lvl: number
  group: string
  lines: string[]
  /** Etiquetas de aparición y su peso (el primero que tenga la base manda). */
  wk: string[]
  wv: number[]
  tags: string[]
  /** Mod profanado (solo por Desecración). */
  des?: boolean
}
export interface CraftBase {
  name: string
  type: string
  sub?: string
  tags: string[]
  implicit?: string
  lvl: number
}
export interface CraftEssenceMod {
  id: string
  t: 'P' | 'S'
  group: string
  lines: string[]
  lvl: number
}
export interface CraftEssence {
  id: string
  name: string
  type: string
  lvl: number
  mods: Record<string, CraftEssenceMod> | []
}
export interface CraftData {
  mods: CraftMod[]
  bases: CraftBase[]
  essences: CraftEssence[]
}

export type Rarity = 'normal' | 'magic' | 'rare'

export interface ItemMod {
  id: string
  t: 'P' | 'S'
  group: string
  lvl: number
  /** Líneas con rangos "(5-8)" y los valores que salieron, en orden. */
  lines: string[]
  values: number[]
  fractured?: boolean
  des?: boolean
  /** Profanado sin revelar: ocupa hueco pero aún no tiene mod. */
  unrevealed?: boolean
  essence?: boolean
}

export interface CraftItem {
  base: string
  ilvl: number
  rarity: Rarity
  mods: ItemMod[]
  corrupted: boolean
  /** Engarces de runa añadidos (Vaal). */
  extraSockets?: number
  /** Opciones pendientes al revelar un profanado. */
  reveal?: {
    options: string[]
    rerolls: number
    side: 'P' | 'S'
    lords?: string
  }
  /** Texto de lo que hizo el Vaal (implícito de corrupción simplificado). */
  corruptNote?: string
}

export type OmenId =
  | 'whittling'
  | 'sinistralErasure'
  | 'dextralErasure'
  | 'sinistralAlchemy'
  | 'dextralAlchemy'
  | 'sinistralCoronation'
  | 'dextralCoronation'
  | 'greaterExaltation'
  | 'sinistralExaltation'
  | 'dextralExaltation'
  | 'greaterAnnulment'
  | 'sinistralAnnulment'
  | 'dextralAnnulment'
  | 'light'
  | 'corruption'
  | 'sinistralNecromancy'
  | 'dextralNecromancy'
  | 'abyssalEchoes'
  | 'sovereign'
  | 'liege'
  | 'blackblooded'

export type CurrencyId =
  | 'transmute'
  | 'transmute2'
  | 'transmute3'
  | 'augment'
  | 'augment2'
  | 'augment3'
  | 'regal'
  | 'regal2'
  | 'regal3'
  | 'exalt'
  | 'exalt2'
  | 'exalt3'
  | 'chaos'
  | 'chaos2'
  | 'chaos3'
  | 'alchemy'
  | 'annul'
  | 'divine'
  | 'fracture'
  | 'vaal'
  | 'desecrate'

/** Nivel mínimo de mod de los orbes mayores/perfectos (poe2db: "Minimum Modifier Level"). */
export const MIN_MOD_LEVEL: Partial<Record<CurrencyId, number>> = {
  transmute2: 55,
  transmute3: 70,
  augment2: 55,
  augment3: 70,
  regal2: 35,
  regal3: 50,
  exalt2: 35,
  exalt3: 50,
  chaos2: 35,
  chaos3: 50,
}

export const MAX_AFFIX: Record<Rarity, number> = {
  normal: 0,
  magic: 1,
  rare: 3,
}

export type Rng = () => number

// ---------------------------------------------------------------- índice de datos

export class CraftDb {
  readonly mods = new Map<string, CraftMod>()
  readonly bases = new Map<string, CraftBase>()
  readonly essences: CraftEssence[]
  private poolCache = new Map<string, CraftMod[]>()
  private tierCache = new Map<string, Map<string, number>>()

  /**
   * @param genesis incluir los mods del Árbol Génesis (mecánica de liga): PoB pone sus etiquetas
   *   (genesis_tree_*) en todas las bases, pero con orbes normales no salen.
   */
  constructor(
    readonly data: CraftData,
    readonly genesis = false,
  ) {
    for (const m of data.mods) this.mods.set(m.id, m)
    for (const b of data.bases) this.bases.set(b.name, genesis ? b : { ...b, tags: b.tags.filter((t) => !t.startsWith('genesis_tree')) })
    this.essences = data.essences
  }

  /** Peso de aparición de un mod en una base: la primera etiqueta que tenga la base. */
  static weight(mod: CraftMod, tags: string[]): number {
    for (let i = 0; i < mod.wk.length; i++) if (tags.includes(mod.wk[i])) return mod.wv[i] ?? 0
    return 0
  }

  /** Todos los mods que pueden salir en la base (sin mirar nivel de objeto). */
  pool(baseName: string, desecrated = false): CraftMod[] {
    const key = baseName + (desecrated ? '#d' : '')
    let p = this.poolCache.get(key)
    if (!p) {
      const base = this.bases.get(baseName)
      p = base ? this.data.mods.filter((m) => !!m.des === desecrated && CraftDb.weight(m, base.tags) > 0) : []
      this.poolCache.set(key, p)
    }
    return p
  }

  /** Tier del mod en esa base (1 = el mejor) dentro de su grupo y tipo. */
  tier(baseName: string, mod: { id: string; group: string; t: string; des?: boolean }): number | null {
    const key = baseName + (mod.des ? '#d' : '')
    let tiers = this.tierCache.get(key)
    if (!tiers) {
      tiers = new Map()
      const byGroup = new Map<string, CraftMod[]>()
      for (const m of this.pool(baseName, !!mod.des)) {
        const k = m.group + '|' + m.t
        byGroup.set(k, [...(byGroup.get(k) ?? []), m])
      }
      for (const list of byGroup.values()) list.sort((a, b) => b.lvl - a.lvl).forEach((m, i) => tiers!.set(m.id, i + 1))
      this.tierCache.set(key, tiers)
    }
    return tiers.get(mod.id) ?? null
  }

  essenceKey(base: CraftBase): string {
    return base.sub === 'Warstaff' ? 'Warstaff' : base.type
  }

  essenceMod(e: CraftEssence, baseName: string): CraftEssenceMod | null {
    const base = this.bases.get(baseName)
    if (!base || Array.isArray(e.mods)) return null
    return e.mods[this.essenceKey(base)] ?? null
  }
}

// ---------------------------------------------------------------- valores

const RANGE = /\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g

function rollLine(line: string, rng: Rng): number[] {
  const out: number[] = []
  for (const m of line.matchAll(RANGE)) {
    const a = Number(m[1]),
      b = Number(m[2])
    const dec = Math.max((m[1].split('.')[1] ?? '').length, (m[2].split('.')[1] ?? '').length)
    const f = 10 ** dec
    out.push(Math.round((a + rng() * (b - a)) * f) / f)
    if (dec === 0) out[out.length - 1] = Math.floor(a + rng() * (b - a + 1))
  }
  return out
}

export function rollValues(lines: string[], rng: Rng): number[] {
  return lines.flatMap((l) => rollLine(l, rng))
}

/** Texto final del mod con sus valores. */
export function modText(mod: Pick<ItemMod, 'lines' | 'values'>): string[] {
  let i = 0
  return mod.lines.map((l) => l.replace(RANGE, () => String(mod.values[i++] ?? '?')))
}

/** Rango de cada valor (para mostrar "(5-8)" junto al número). */
export function modRanges(mod: Pick<ItemMod, 'lines'>): [number, number][] {
  return mod.lines.flatMap((l) => [...l.matchAll(RANGE)].map((m) => [Number(m[1]), Number(m[2])] as [number, number]))
}

// ---------------------------------------------------------------- reglas

export const count = (item: CraftItem, t: 'P' | 'S') => item.mods.filter((m) => m.t === t).length
export const freeSlots = (item: CraftItem, t: 'P' | 'S') => MAX_AFFIX[item.rarity] - count(item, t)

export interface AddOpts {
  /** Solo prefijos / solo sufijos. */
  side?: 'P' | 'S'
  minLvl?: number
  /** Rareza con la que se calcula el hueco libre (regal: ya cuenta como raro). */
  asRarity?: Rarity
}

/** Mods que pueden salir ahora al añadir uno, con su peso. */
export function candidates(db: CraftDb, item: CraftItem, opts: AddOpts = {}): { mod: CraftMod; w: number }[] {
  const base = db.bases.get(item.base)
  if (!base) return []
  const rarity = opts.asRarity ?? item.rarity
  const groups = new Set(item.mods.map((m) => m.group))
  const out: { mod: CraftMod; w: number }[] = []
  for (const mod of db.pool(item.base)) {
    if (mod.lvl > item.ilvl || (opts.minLvl && mod.lvl < opts.minLvl)) continue
    if (opts.side && mod.t !== opts.side) continue
    if (groups.has(mod.group)) continue
    if (MAX_AFFIX[rarity] - count(item, mod.t) <= 0) continue
    out.push({ mod, w: CraftDb.weight(mod, base.tags) })
  }
  return out
}

function pick<T>(list: { w: number; v: T }[], rng: Rng): T | null {
  const total = list.reduce((s, x) => s + x.w, 0)
  if (total <= 0) return null
  let r = rng() * total
  for (const x of list) if ((r -= x.w) < 0) return x.v
  return list[list.length - 1].v
}

function newMod(mod: CraftMod, rng: Rng, extra: Partial<ItemMod> = {}): ItemMod {
  return {
    id: mod.id,
    t: mod.t,
    group: mod.group,
    lvl: mod.lvl,
    lines: mod.lines,
    values: rollValues(mod.lines, rng),
    ...extra,
  }
}

/** Añade un mod al azar. Devuelve el mod o null si no cabe ninguno. */
function addRandom(db: CraftDb, item: CraftItem, rng: Rng, opts: AddOpts = {}): ItemMod | null {
  const mod = pick(
    candidates(db, item, opts).map((c) => ({ w: c.w, v: c.mod })),
    rng,
  )
  if (!mod) return null
  const m = newMod(mod, rng)
  item.mods.push(m)
  return m
}

/** Quita un mod al azar (los fracturados no se pueden quitar). */
function removeRandom(item: CraftItem, rng: Rng, filter: (m: ItemMod) => boolean = () => true, lowest = false): ItemMod | null {
  let list = item.mods.filter((m) => !m.fractured && filter(m))
  if (!list.length) return null
  if (lowest) {
    const min = Math.min(...list.map((m) => m.lvl))
    list = list.filter((m) => m.lvl === min)
  }
  const m = list[Math.floor(rng() * list.length)]
  item.mods.splice(item.mods.indexOf(m), 1)
  return m
}

export class CraftError extends Error {}
const fail = (msg: string): never => {
  throw new CraftError(msg)
}

export interface CraftResult {
  item: CraftItem
  /** Omens gastados. */
  used: OmenId[]
  log: string
}

const clone = (item: CraftItem): CraftItem => JSON.parse(JSON.stringify(item))
const sideOf = (omens: Set<OmenId>, sin: OmenId, dex: OmenId): 'P' | 'S' | undefined => (omens.has(sin) ? 'P' : omens.has(dex) ? 'S' : undefined)

/** Aplica un orbe. Lanza CraftError si no se puede usar en ese objeto. */
export function applyCurrency(db: CraftDb, input: CraftItem, cur: CurrencyId, omens: Set<OmenId>, rng: Rng = Math.random): CraftResult {
  const item = clone(input)
  const used: OmenId[] = []
  const use = (o: OmenId) => omens.has(o) && used.push(o)
  if (item.corrupted) fail(tr('El objeto está corrupto: ya no se puede modificar.'))
  if (item.reveal) fail(tr('Primero revela el mod profanado.'))
  const minLvl = MIN_MOD_LEVEL[cur]
  const family = cur.replace(/\d$/, '')
  const noRoom = tr('No queda ningún mod posible (hueco lleno o nivel de objeto/mod insuficiente).')

  switch (family) {
    case 'transmute': {
      if (item.rarity !== 'normal') fail(tr('Solo en objetos normales.'))
      item.rarity = 'magic'
      if (!addRandom(db, item, rng, { minLvl })) fail(noRoom)
      return { item, used, log: tr('Mágico con 1 mod') }
    }
    case 'augment': {
      if (item.rarity !== 'magic') fail(tr('Solo en objetos mágicos.'))
      if (item.mods.length >= 2) fail(tr('El objeto mágico ya tiene 2 mods.'))
      if (!addRandom(db, item, rng, { minLvl })) fail(noRoom)
      return { item, used, log: tr('Añade 1 mod') }
    }
    case 'regal': {
      if (item.rarity !== 'magic') fail(tr('Solo en objetos mágicos.'))
      const side = sideOf(omens, 'sinistralCoronation', 'dextralCoronation')
      item.rarity = 'rare'
      if (!addRandom(db, item, rng, { minLvl, side })) fail(noRoom)
      use('sinistralCoronation')
      use('dextralCoronation')
      return { item, used, log: tr('Raro + 1 mod') }
    }
    case 'exalt': {
      if (item.rarity !== 'rare') fail(tr('Solo en objetos raros.'))
      if (item.mods.length >= 6) fail(tr('El objeto ya tiene 6 mods.'))
      const side = sideOf(omens, 'sinistralExaltation', 'dextralExaltation')
      const n = omens.has('greaterExaltation') ? 2 : 1
      let added = 0
      for (let i = 0; i < n; i++) if (addRandom(db, item, rng, { minLvl, side })) added++
      if (!added) fail(noRoom)
      use('greaterExaltation')
      use('sinistralExaltation')
      use('dextralExaltation')
      return { item, used, log: tr('Añade {added} mod{v}', { added, v: added > 1 ? 's' : '' }) }
    }
    case 'chaos': {
      if (item.rarity !== 'rare') fail(tr('Solo en objetos raros.'))
      const side = sideOf(omens, 'sinistralErasure', 'dextralErasure')
      const gone = removeRandom(item, rng, (m) => !side || m.t === side, omens.has('whittling'))
      if (!gone) fail(tr('No hay ningún mod que se pueda quitar.'))
      addRandom(db, item, rng, { minLvl })
      use('whittling')
      use('sinistralErasure')
      use('dextralErasure')
      return { item, used, log: tr('Quita 1 mod y añade otro') }
    }
    case 'alchemy': {
      if (item.rarity === 'rare') fail(tr('Solo en objetos normales o mágicos.'))
      item.mods = item.mods.filter((m) => m.fractured)
      item.rarity = 'rare'
      const forced = sideOf(omens, 'sinistralAlchemy', 'dextralAlchemy')
      for (let i = 0; i < 4; i++) {
        const side = forced && count(item, forced) < 3 ? forced : undefined
        addRandom(db, item, rng, { side })
      }
      use('sinistralAlchemy')
      use('dextralAlchemy')
      return { item, used, log: tr('Raro con 4 mods') }
    }
    case 'annul': {
      if (item.rarity === 'normal' || !item.mods.length) fail(tr('No tiene mods que quitar.'))
      const side = sideOf(omens, 'sinistralAnnulment', 'dextralAnnulment')
      const onlyDes = omens.has('light')
      const n = omens.has('greaterAnnulment') ? 2 : 1
      let removed = 0
      for (let i = 0; i < n; i++) if (removeRandom(item, rng, (m) => (!side || m.t === side) && (!onlyDes || !!m.des))) removed++
      if (!removed) fail(tr('No hay ningún mod que se pueda quitar con esos augurios.'))
      use('greaterAnnulment')
      use('sinistralAnnulment')
      use('dextralAnnulment')
      use('light')
      return {
        item,
        used,
        log: `Quita ${removed} mod${removed > 1 ? 's' : ''}`,
      }
    }
    case 'divine': {
      if (!item.mods.length) fail(tr('No tiene mods.'))
      for (const m of item.mods) if (!m.fractured && !m.unrevealed) m.values = rollValues(m.lines, rng)
      return { item, used, log: tr('Nuevos valores') }
    }
    case 'fracture': {
      if (item.rarity !== 'rare' || item.mods.length < 4) fail(tr('Necesita un objeto raro con al menos 4 mods.'))
      if (item.mods.some((m) => m.fractured)) fail(tr('Ya tiene un mod fracturado.'))
      const list = item.mods.filter((m) => !m.unrevealed)
      list[Math.floor(rng() * list.length)].fractured = true
      return { item, used, log: 'Fractura 1 mod' }
    }
    case 'vaal': {
      // Simplificado: sin cambios, nuevos valores, engarce extra o implícito de corrupción.
      const r = Math.floor(rng() * (omens.has('corruption') ? 3 : 4))
      item.corrupted = true
      use('corruption')
      if (r === 0) {
        for (const m of item.mods) if (!m.fractured && !m.unrevealed) m.values = rollValues(m.lines, rng)
        return { item, used, log: tr('Corrupto: nuevos valores') }
      }
      if (r === 1) {
        item.extraSockets = (item.extraSockets ?? 0) + 1
        return { item, used, log: tr('Corrupto: +1 engarce') }
      }
      if (r === 2) {
        item.corruptNote = tr('Implícito de corrupción')
        return { item, used, log: tr('Corrupto: implícito de corrupción') }
      }
      return { item, used, log: tr('Corrupto: sin cambios') }
    }
    case 'desecrate': {
      if (item.rarity !== 'rare') fail(tr('Solo en objetos raros.'))
      if (item.mods.some((m) => m.des)) fail(tr('Ya tiene un mod profanado.'))
      const forced = sideOf(omens, 'sinistralNecromancy', 'dextralNecromancy')
      const sides = (forced ? [forced] : (['P', 'S'] as const).filter((s) => freeSlots(item, s) > 0)) as ('P' | 'S')[]
      const side = sides.filter((s) => freeSlots(item, s) > 0)[Math.floor(rng() * sides.length)]
      if (!side) fail(tr('No queda hueco para un mod profanado.'))
      const lords = omens.has('sovereign') ? 'ulaman_mod' : omens.has('liege') ? 'amanamu_mod' : omens.has('blackblooded') ? 'kurgal_mod' : undefined
      item.mods.push({
        id: 'unrevealed',
        t: side,
        group: '__unrevealed',
        lvl: 0,
        lines: [tr('Mod profanado sin revelar')],
        values: [],
        des: true,
        unrevealed: true,
      })
      item.reveal = {
        options: [],
        rerolls: omens.has('abyssalEchoes') ? 1 : 0,
        side,
        lords,
      }
      item.reveal.options = revealOptions(db, item, rng)
      for (const o of ['sinistralNecromancy', 'dextralNecromancy', 'sovereign', 'liege', 'blackblooded', 'abyssalEchoes'] as OmenId[]) use(o)
      return {
        item,
        used,
        log: tr('Profanado ({v}) sin revelar', { v: side === 'P' ? 'prefijo' : 'sufijo' }),
      }
    }
  }
  return fail('Orbe desconocido.')
}

/** 3 opciones para revelar el profanado (del lado que tocó). */
export function revealOptions(db: CraftDb, item: CraftItem, rng: Rng): string[] {
  const r = item.reveal!
  const base = db.bases.get(item.base)!
  const groups = new Set(item.mods.map((m) => m.group))
  let list = db.pool(item.base, true).filter((m) => m.t === r.side && m.lvl <= item.ilvl && !groups.has(m.group))
  if (r.lords && list.some((m) => m.tags.includes(r.lords!))) list = list.filter((m) => m.tags.includes(r.lords!))
  const opts: string[] = []
  const pool = list.map((m) => ({ w: CraftDb.weight(m, base.tags), v: m }))
  while (opts.length < 3 && pool.length) {
    const m = pick(pool, rng)
    if (!m) break
    opts.push(m.id)
    // Sin repetir grupo entre las opciones.
    for (let i = pool.length - 1; i >= 0; i--) if (pool[i].v.group === m.group) pool.splice(i, 1)
  }
  return opts
}

export function chooseReveal(db: CraftDb, input: CraftItem, modId: string, rng: Rng = Math.random): CraftItem {
  const item = clone(input)
  const mod = db.mods.get(modId)
  if (!item.reveal || !mod) fail(tr('No hay nada que revelar.'))
  const i = item.mods.findIndex((m) => m.unrevealed)
  item.mods[i] = newMod(mod!, rng, { des: true })
  delete item.reveal
  return item
}

export function rerollReveal(db: CraftDb, input: CraftItem, rng: Rng = Math.random): CraftItem {
  const item = clone(input)
  if (!item.reveal || item.reveal.rerolls <= 0) fail(tr('No te quedan cambios de opciones (Augurio de ecos abisales).'))
  item.reveal!.rerolls--
  item.reveal!.options = revealOptions(db, item, rng)
  return item
}

/** Esencia: mágico -> raro con mod garantizado; las perfectas (y las de corrupción) quitan un mod de un raro y lo añaden. */
export function applyEssence(db: CraftDb, input: CraftItem, ess: CraftEssence, rng: Rng = Math.random): CraftResult {
  const item = clone(input)
  if (item.corrupted) fail(tr('El objeto está corrupto.'))
  if (item.reveal) fail(tr('Primero revela el mod profanado.'))
  const em = db.essenceMod(ess, item.base)
  if (!em) fail(tr('Esta esencia no sirve para este tipo de objeto.'))
  const replaces = /^Perfect /.test(ess.name) || ess.lvl <= 1
  if (replaces) {
    if (item.rarity !== 'rare') fail(tr('Las esencias perfectas y de corrupción solo se usan en objetos raros.'))
    // Quita un mod al azar; si el lado del mod de la esencia está lleno, tiene que salir de ese lado.
    const sideFull = freeSlots(item, em!.t) <= 0
    const same = item.mods.find((m) => m.group === em!.group && !m.fractured)
    if (same) item.mods.splice(item.mods.indexOf(same), 1)
    else if (!removeRandom(item, rng, (m) => !sideFull || m.t === em!.t)) fail(tr('No hay ningún mod que se pueda quitar.'))
  } else {
    if (item.rarity !== 'magic') fail(tr('Esta esencia solo se usa en objetos mágicos (los convierte en raros).'))
    if (item.mods.some((m) => m.group === em!.group)) fail(tr('El objeto ya tiene un mod de ese tipo.'))
    item.rarity = 'rare'
  }
  if (freeSlots(item, em!.t) <= 0) fail(tr('No queda hueco para el mod de la esencia.'))
  item.mods.push({
    id: em!.id,
    t: em!.t,
    group: em!.group,
    lvl: em!.lvl,
    lines: em!.lines,
    values: rollValues(em!.lines, rng),
    essence: true,
  })
  return { item, used: [], log: ess.name }
}

/** Probabilidad de cada mod de salir al añadir uno (exalt/augment/regal...), con las restricciones dadas. */
export function addChances(db: CraftDb, item: CraftItem, opts: AddOpts = {}): Map<string, number> {
  const list = candidates(db, item, opts)
  const total = list.reduce((s, c) => s + c.w, 0)
  return new Map(list.map((c) => [c.mod.id, total ? c.w / total : 0]))
}

/** Texto de objeto como lo copia el juego (para Path of Building y para pegar). */
export function itemText(db: CraftDb, item: CraftItem, name = 'Objeto Crafteado'): string {
  const base = db.bases.get(item.base)
  const lines = [`Rarity: ${item.rarity === 'rare' ? 'Rare' : item.rarity === 'magic' ? 'Magic' : 'Normal'}`]
  if (item.rarity === 'rare') lines.push(name)
  lines.push(item.base, `Item Level: ${item.ilvl}`)
  const implicits = base?.implicit ? base.implicit.split('\n') : []
  lines.push(`Implicits: ${implicits.length}`, ...implicits)
  for (const m of item.mods) {
    if (m.unrevealed) continue
    const tag = m.fractured ? '{fractured}' : m.des ? '{desecrated}' : ''
    for (const l of modText(m)) lines.push(tag + l)
  }
  if (item.corrupted) lines.push('Corrupted')
  return lines.join('\n')
}

export function newItem(base: string, ilvl: number): CraftItem {
  return { base, ilvl, rarity: 'normal', mods: [], corrupted: false }
}

// ---------------------------------------------------------------- nombres del juego

const TIER_EN = { '': '', '2': 'Greater ', '3': 'Perfect ' } as Record<string, string>
const FAMILY_EN: Record<string, string> = {
  transmute: 'Orb of Transmutation',
  augment: 'Orb of Augmentation',
  regal: 'Regal Orb',
  exalt: 'Exalted Orb',
  chaos: 'Chaos Orb',
  alchemy: 'Orb of Alchemy',
  annul: 'Orb of Annulment',
  divine: 'Divine Orb',
  fracture: 'Fracturing Orb',
  vaal: 'Vaal Orb',
}
export const OMEN_EN: Record<OmenId, string> = {
  whittling: 'Omen of Whittling',
  sinistralErasure: 'Omen of Sinistral Erasure',
  dextralErasure: 'Omen of Dextral Erasure',
  sinistralAlchemy: 'Omen of Sinistral Alchemy',
  dextralAlchemy: 'Omen of Dextral Alchemy',
  sinistralCoronation: 'Omen of Sinistral Coronation',
  dextralCoronation: 'Omen of Dextral Coronation',
  greaterExaltation: 'Omen of Greater Exaltation',
  sinistralExaltation: 'Omen of Sinistral Exaltation',
  dextralExaltation: 'Omen of Dextral Exaltation',
  greaterAnnulment: 'Omen of Greater Annulment',
  sinistralAnnulment: 'Omen of Sinistral Annulment',
  dextralAnnulment: 'Omen of Dextral Annulment',
  light: 'Omen of Light',
  corruption: 'Omen of Corruption',
  sinistralNecromancy: 'Omen of Sinistral Necromancy',
  dextralNecromancy: 'Omen of Dextral Necromancy',
  abyssalEchoes: 'Omen of Abyssal Echoes',
  sovereign: 'Omen of the Sovereign',
  liege: 'Omen of the Liege',
  blackblooded: 'Omen of the Blackblooded',
}
/** Hueso de desecración que corresponde a la base (mandíbula: armas; costilla: armaduras; clavícula: joyería). */
export function boneFor(base?: CraftBase | null): string {
  const t = base?.type ?? ''
  return /Ring|Amulet|Belt/.test(t) ? 'Preserved Collarbone' : /Helmet|Gloves|Boots|Body|Shield|Focus|Buckler/.test(t) ? 'Preserved Rib' : 'Preserved Jawbone'
}
/** Nombre en inglés (el del juego y del trade) de un orbe. */
export function currencyName(cur: CurrencyId, base?: CraftBase | null): string {
  if (cur === 'desecrate') return boneFor(base)
  const fam = cur.replace(/\d$/, '')
  return TIER_EN[cur.slice(fam.length)] + FAMILY_EN[fam]
}

// ---------------------------------------------------------------- importar un objeto copiado

/** Tier de un mod por su nivel dentro de su grupo (sirve también para los de esencia). */
export function tierByLevel(db: CraftDb, base: string, group: string, t: 'P' | 'S', lvl: number, des = false): number {
  return 1 + db.pool(base, des).filter((m) => m.group === group && m.t === t && m.lvl > lvl).length
}
export function modTier(db: CraftDb, base: string, m: ItemMod): number {
  return db.tier(base, m) ?? tierByLevel(db, base, m.group, m.t, m.lvl, !!m.des)
}

const NUM = String.raw`([+-]?\d+(?:\.\d+)?)`
const reCache = new Map<string, RegExp>()
function lineRe(line: string): RegExp {
  let re = reCache.get(line)
  if (!re) {
    const parts = line.split(/\(-?\d+(?:\.\d+)?--?\d+(?:\.\d+)?\)/)
    const body = parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(NUM)
    re = new RegExp('^' + body + '$', 'i')
    reCache.set(line, re)
  }
  return re
}

interface Cand {
  id: string
  t: 'P' | 'S'
  group: string
  lvl: number
  lines: string[]
  affix?: string
  des?: boolean
  essence?: boolean
}

export interface ImportResult {
  item: CraftItem
  unknown: string[]
}

/**
 * Convierte el texto copiado del juego (Ctrl+C o, mejor, Ctrl+Alt+C) en un objeto del simulador.
 * Cada línea se compara con los mods que pueden salir en esa base; con Ctrl+Alt+C se usa además el
 * nombre del afijo y si es prefijo o sufijo.
 */
export function importItem(db: CraftDb, p: ParsedItem): ImportResult {
  if (!['Normal', 'Magic', 'Rare'].includes(p.rarity)) throw new CraftError(tr('Solo objetos normales, mágicos o raros.'))
  // Los mágicos no tienen línea de base: "Prefijo Base de Sufijo".
  let base = db.bases.get(p.baseType)?.name
  if (!base) {
    for (const name of db.bases.keys()) if ((p.baseType.includes(name) || p.name.includes(name)) && name.length > (base?.length ?? 0)) base = name
  }
  if (!base) throw new CraftError(tr('No conozco la base "{baseType}".', { baseType: p.baseType }))
  const ilvl = p.itemLevel ?? 82
  const cands: Cand[] = [
    ...db.pool(base).map((m) => ({ ...m, des: false })),
    ...db.pool(base, true).map((m) => ({ ...m, des: true })),
    ...db.essences.flatMap((e) => {
      const em = db.essenceMod(e, base!)
      return em && !db.mods.has(em.id) ? [{ ...em, essence: true }] : []
    }),
  ].sort((a, b) => b.lines.length - a.lines.length)

  const lines = p.mods.filter((m) => m.source === 'explicit' || m.source === 'fractured' || m.source === 'desecrated')
  const mods: ItemMod[] = []
  const unknown: string[] = []
  let i = 0
  while (i < lines.length) {
    const first = lines[i]
    // Con Ctrl+Alt+C, las líneas bajo la misma cabecera son un solo mod.
    const block = first.header ? lines.slice(i).filter((l, k) => lines[i + k]?.header === first.header) : null
    const side = first.affix === 'prefix' ? 'P' : first.affix === 'suffix' ? 'S' : undefined
    const find = (strict: boolean) => {
      let best: { c: Cand; values: number[]; score: number } | null = null
      for (const c of cands) {
        if (strict && block && c.lines.length !== block.length) continue
        if (strict && side && c.t !== side) continue
        if (c.lines.length > lines.length - i) continue
        if (!!c.des !== (first.source === 'desecrated') && !c.essence && first.source !== 'fractured') continue
        const values: number[] = []
        let ok = true
        for (let k = 0; k < c.lines.length && ok; k++) {
          const m = lineRe(c.lines[k]).exec(lines[i + k].text)
          if (!m) ok = false
          else values.push(...m.slice(1).map(Number))
        }
        if (!ok) continue
        // Mejor el que tenga los valores dentro de su rango, el nombre de afijo igual y nivel posible.
        const ranges = modRanges(c)
        let score = ranges.filter(([a, b], k) => values[k] >= Math.min(a, b) && values[k] <= Math.max(a, b)).length * 10 - ranges.length * 10
        if (first.affixName && c.affix === first.affixName) score += 100
        if (c.lvl > ilvl) score -= 50
        score += c.lines.length * 1000
        if (!best || score > best.score) best = { c, values, score }
      }
      return best
    }
    // Si la cabecera no cuadra con ningún mod (texto editado, otro parche), se prueba línea a línea.
    const best = find(true) ?? find(false)
    if (!best) {
      unknown.push(first.text)
      i++
      continue
    }
    const c = best.c
    mods.push({
      id: c.id,
      t: c.t,
      group: c.group,
      lvl: c.lvl,
      lines: c.lines,
      values: best.values,
      ...(first.source === 'fractured' ? { fractured: true } : {}),
      ...(c.des ? { des: true } : {}),
      ...(c.essence ? { essence: true } : {}),
    })
    i += c.lines.length
  }
  const rarity = p.rarity === 'Rare' ? 'rare' : p.rarity === 'Magic' ? 'magic' : 'normal'
  return {
    item: { base, ilvl, rarity, mods, corrupted: p.corrupted },
    unknown,
  }
}

// ---------------------------------------------------------------- planificador

/** Lo que se quiere tener en el objeto: un grupo de mod en un lado, con tier mínimo opcional. */
export interface CraftGoal {
  group: string
  t: 'P' | 'S'
  des?: boolean
  maxTier?: number
  label: string
}

export interface PlanVariant {
  id: string
  label: string
  desc: string
  /** Omens para elegir el lado al añadir (exaltación, coronación, necromancia, señores del abismo): baratos. */
  addOmens: boolean
  /** Omens para elegir el lado al anular (y Omen of Light): suelen ser caros. */
  annulOmens: boolean
  /** Caos + Omen of Whittling para quitar el mod de menor nivel cuando es de los que sobran. */
  whittling: boolean
  /** Orbes mayores o perfectos cuando el mod buscado es de nivel alto. */
  orbTiers: boolean
  essences: boolean
  echoes: boolean
}
const V = (id: string, label: string, desc: string, f: Partial<PlanVariant>): PlanVariant => ({
  id, label, desc, addOmens: false, annulOmens: false, whittling: false, orbTiers: false, essences: false, echoes: false, ...f,
})
export const PLAN_VARIANTS: PlanVariant[] = [
  V('basic', tr('Sin augurios'), tr('Exaltados y anulaciones normales.'), {}),
  V('add', tr('Augurios de exaltar'), tr('Augurios de prefijo/sufijo al exaltar (y al profanar) para añadir solo en el lado que toca.'), { addOmens: true, echoes: true }),
  V('tiers', tr('Augurios de exaltar + orbes superiores/perfectos'), tr('Además, orbes superiores o perfectos cuando el mod buscado es de nivel alto (quitan los tiers bajos).'), { addOmens: true, orbTiers: true, echoes: true }),
  V('whittling', tr('… + Orbe de caos con Augurio de tallado'), tr('Cuando lo que sobra es el mod de menor nivel, Orbe de caos + Augurio de tallado lo quita sin tocar los buenos.'), { addOmens: true, orbTiers: true, whittling: true, echoes: true }),
  V('all', tr('… + augurios de anular'), tr('Además, augurios de prefijo/sufijo al anular para no quitar mods del otro lado.'), { addOmens: true, orbTiers: true, whittling: true, annulOmens: true, echoes: true }),
  V('essence', tr('Todo + esencias'), tr('Usa una esencia cuando garantiza un mod buscado.'), { addOmens: true, orbTiers: true, whittling: true, annulOmens: true, essences: true, echoes: true }),
]

export type PlanStep =
  | { kind: 'cur'; cur: CurrencyId; omens: OmenId[]; why: string }
  | { kind: 'ess'; ess: CraftEssence; why: string }
  | { kind: 'reveal'; id: string; why: string }
  | { kind: 'reroll'; why: string }
  | { kind: 'done' }
  | { kind: 'stuck'; why: string }

/** ¿El mod cumple el objetivo? */
export function meets(db: CraftDb, item: CraftItem, m: ItemMod, g: CraftGoal): boolean {
  if (m.unrevealed || m.group !== g.group || m.t !== g.t || !!m.des !== !!g.des) return false
  return !g.maxTier || modTier(db, item.base, m) <= g.maxTier
}
const missingGoals = (db: CraftDb, item: CraftItem, goals: CraftGoal[]) => goals.filter((g) => !item.mods.some((m) => meets(db, item, m, g)))
const wanted = (db: CraftDb, item: CraftItem, m: ItemMod, goals: CraftGoal[]) => m.fractured || goals.some((g) => meets(db, item, m, g))

/** Mods de la base que cumplen el objetivo (para saber si se puede y qué orbe conviene). */
export function goalMods(db: CraftDb, item: CraftItem, g: CraftGoal): CraftMod[] {
  return db
    .pool(item.base, !!g.des)
    .filter((m) => m.group === g.group && m.t === g.t && m.lvl <= item.ilvl && (!g.maxTier || (db.tier(item.base, m) ?? 99) <= g.maxTier))
}
function essenceFor(db: CraftDb, item: CraftItem, g: CraftGoal, perfect: boolean): CraftEssence | null {
  if (g.des) return null
  let best: { e: CraftEssence; lvl: number } | null = null
  for (const e of db.essences) {
    const em = db.essenceMod(e, item.base)
    if (!em || em.group !== g.group || em.t !== g.t) continue
    const isPerfect = /^Perfect /.test(e.name) || e.lvl <= 1
    if (isPerfect !== perfect) continue
    if (g.maxTier && tierByLevel(db, item.base, em.group, em.t, em.lvl) > g.maxTier) continue
    if (!best || em.lvl > best.lvl) best = { e, lvl: em.lvl }
  }
  return best?.e ?? null
}

/** Siguiente paso de la estrategia para acercarse a los objetivos. */
export function nextStep(db: CraftDb, item: CraftItem, goals: CraftGoal[], v: PlanVariant): PlanStep {
  if (item.corrupted) return { kind: 'stuck', why: tr('El objeto está corrupto.') }
  const miss = missingGoals(db, item, goals)
  if (item.reveal) {
    const hit = item.reveal.options.find((id) => {
      const m = db.mods.get(id)!
      return miss.some((g) => g.des && m.group === g.group && m.t === g.t && (!g.maxTier || (db.tier(item.base, { ...m, des: true }) ?? 99) <= g.maxTier))
    })
    if (hit)
      return {
        kind: 'reveal',
        id: hit,
        why: tr('Elige el mod profanado que buscas.'),
      }
    if (item.reveal.rerolls > 0)
      return {
        kind: 'reroll',
        why: tr('Ninguna opción sirve: cambia las 3 opciones (Abyssal Echoes).'),
      }
    return {
      kind: 'reveal',
      id: item.reveal.options[0],
      why: tr('Ninguna opción sirve: elige cualquiera y luego se quita.'),
    }
  }
  if (!miss.length) return { kind: 'done' }
  const base = db.bases.get(item.base)
  const free = (t: 'P' | 'S', r: Rarity = item.rarity) => MAX_AFFIX[r] - count(item, t)
  const unwanted = item.mods.filter((m) => !wanted(db, item, m, goals))
  const sideName = (t: 'P' | 'S') => (t === 'P' ? 'prefijo' : 'sufijo')
  const other = (t: 'P' | 'S') => (t === 'P' ? 'S' : 'P')
  const tierFor = (fam: 'transmute' | 'augment' | 'regal' | 'exalt' | 'chaos', want: CraftGoal[]): CurrencyId => {
    if (!v.orbTiers || !want.length) return fam
    const min = Math.min(...want.flatMap((g) => goalMods(db, item, g).map((m) => m.lvl)))
    const hi = fam === 'transmute' || fam === 'augment' ? [70, 55] : [50, 35]
    return (min >= hi[0] ? fam + '3' : min >= hi[1] ? fam + '2' : fam) as CurrencyId
  }
  const normal = miss.filter((g) => !g.des)

  if (item.rarity === 'normal') {
    if (v.essences && normal.some((g) => essenceFor(db, item, g, false)))
      return {
        kind: 'cur',
        cur: 'transmute',
        omens: [],
        why: tr('Pásalo a mágico para poder usar la esencia.'),
      }
    return {
      kind: 'cur',
      cur: tierFor('transmute', normal),
      omens: [],
      why: tr('Pásalo a mágico.'),
    }
  }

  if (item.rarity === 'magic') {
    if (v.essences) {
      for (const g of normal) {
        const e = essenceFor(db, item, g, false)
        if (e && !item.mods.some((m) => m.group === g.group))
          return {
            kind: 'ess',
            ess: e,
            why: tr('Garantiza "{label}" y lo hace raro.', { label: g.label }),
          }
      }
    }
    const aim = normal.filter((g) => free(g.t) > 0)
    if (item.mods.length < 2 && aim.length)
      return {
        kind: 'cur',
        cur: tierFor('augment', aim),
        omens: [],
        why: tr('Añade el segundo mod del mágico.'),
      }
    const want = normal.filter((g) => free(g.t, 'rare') > 0)
    const t = want[0]?.t
    const omen: OmenId[] =
      v.addOmens && t && want.every((g) => g.t === t) && free(other(t), 'rare') > 0 ? [t === 'P' ? 'sinistralCoronation' : 'dextralCoronation'] : []
    return {
      kind: 'cur',
      cur: tierFor(
        'regal',
        want.filter((g) => !t || g.t === t),
      ),
      omens: omen,
      why: tr('Pásalo a raro.'),
    }
  }

  // Raro.
  const need = (t: 'P' | 'S') => miss.filter((g) => g.t === t).length
  // 1) Esencia perfecta que garantiza un objetivo (quita un mod al azar: solo si sobra alguno).
  if (v.essences && unwanted.length) {
    for (const g of normal) {
      const e = essenceFor(db, item, g, true)
      if (e && !item.mods.some((m) => m.group === g.group))
        return {
          kind: 'ess',
          ess: e,
          why: tr('Garantiza "{label}" (quita un mod al azar).', { label: g.label }),
        }
    }
  }
  // 2) Hace falta hueco: quitar lo que sobra en ese lado.
  for (const t of ['P', 'S'] as const) {
    const extra = unwanted.filter((m) => m.t === t)
    if (need(t) > free(t) && extra.length) {
      const desOnly = extra.every((m) => m.des) && extra.length && item.mods.filter((m) => !m.fractured).length > extra.length
      if (v.annulOmens && desOnly)
        return {
          kind: 'cur',
          cur: 'annul',
          omens: ['light'],
          why: tr('Quita el mod profanado que sobra.'),
        }
      // Si los mods de menor nivel son todos de los que sobran, Caos + Omen of Whittling quita uno de ellos
      // (sin riesgo para los buenos) y de paso añade otro mod.
      const removable = item.mods.filter((m) => !m.fractured && !m.unrevealed)
      const minLvl = Math.min(...removable.map((m) => m.lvl))
      if (v.whittling && removable.filter((m) => m.lvl === minLvl).every((m) => !wanted(db, item, m, goals))) {
        return { kind: 'cur', cur: tierFor('chaos', normal), omens: ['whittling'], why: tr('Quita el mod de menor nivel (uno que sobra) y añade otro.') }
      }
      const otherRemovable = item.mods.some((m) => m.t !== t && !m.fractured)
      return {
        kind: 'cur',
        cur: 'annul',
        omens: v.annulOmens && otherRemovable ? [t === 'P' ? 'sinistralAnnulment' : 'dextralAnnulment'] : [],
        why: tr('Quita un {v} que sobra para hacer hueco.', { v: sideName(t) }),
      }
    }
  }
  // 3) Profanado buscado.
  const desGoal = miss.find((g) => g.des)
  if (desGoal) {
    const hasDes = item.mods.some((m) => m.des)
    if (hasDes) {
      return {
        kind: 'cur',
        cur: 'annul',
        omens: v.annulOmens ? ['light'] : [],
        why: tr('El profanado no es el que buscas: quítalo.'),
      }
    }
    if (free(desGoal.t) > 0) {
      const omens: OmenId[] = []
      if (v.addOmens && free(other(desGoal.t)) > 0) omens.push(desGoal.t === 'P' ? 'sinistralNecromancy' : 'dextralNecromancy')
      if (v.addOmens) {
        // Si el mod buscado es de un solo señor del abismo, su omen deja solo mods suyos.
        const LORDS = {
          ulaman_mod: 'sovereign',
          amanamu_mod: 'liege',
          kurgal_mod: 'blackblooded',
        } as const
        const lords = new Set(goalMods(db, item, desGoal).flatMap((m) => m.tags.filter((x): x is keyof typeof LORDS => x in LORDS)))
        const lord = lords.size === 1 ? LORDS[[...lords][0]] : null
        if (lord && /Ring|Amulet|Belt|Bow|Crossbow|Wand|Staff|Sceptre|Hand|Spear|Flail|Claw|Dagger|Talisman|Quiver/.test(base?.type ?? '')) omens.push(lord)
      }
      if (v.echoes) omens.push('abyssalEchoes')
      return {
        kind: 'cur',
        cur: 'desecrate',
        omens,
        why: tr('Añade el {v} profanado.', { v: sideName(desGoal.t) }),
      }
    }
  }
  // 4) Exaltar en el lado que falta.
  const sides = (['P', 'S'] as const).filter((t) => normal.some((g) => g.t === t) && free(t) > 0 && item.mods.length < 6)
  if (sides.length) {
    const t = sides[0]
    const want = normal.filter((g) => g.t === t)
    const omen: OmenId[] = v.addOmens && free(other(t)) > 0 ? [t === 'P' ? 'sinistralExaltation' : 'dextralExaltation'] : []
    return {
      kind: 'cur',
      cur: tierFor('exalt', want),
      omens: omen,
      why: omen.length ? tr('Añade un {v}.', { v: sideName(t) }) : tr('Añade un mod al azar (buscas un {v}).', { v: sideName(t) }),
    }
  }
  return {
    kind: 'stuck',
    why: tr('No queda hueco para lo que buscas (los mods que hay son los que quieres conservar o están fracturados).'),
  }
}

export function stepLabel(db: CraftDb, item: CraftItem, s: PlanStep): string {
  if (s.kind === 'cur') return [currencyName(s.cur, db.bases.get(item.base)), ...s.omens.map((o) => OMEN_EN[o])].map(gname).join(' + ')
  if (s.kind === 'ess') return gname(s.ess.name)
  if (s.kind === 'reveal') return tr('Revelar profanado')
  if (s.kind === 'reroll') return tr('Cambiar opciones ({omen})', { omen: gname('Omen of Abyssal Echoes') })
  return ''
}

/** Aplica un paso del plan. */
export function applyStep(db: CraftDb, item: CraftItem, s: PlanStep, rng: Rng = Math.random): CraftItem {
  if (s.kind === 'cur') return applyCurrency(db, item, s.cur, new Set(s.omens), rng).item
  if (s.kind === 'ess') return applyEssence(db, item, s.ess, rng).item
  if (s.kind === 'reveal') return chooseReveal(db, item, s.id, rng)
  if (s.kind === 'reroll') return rerollReveal(db, item, rng)
  return item
}

export interface PlanResult {
  variant: PlanVariant
  /** Proporción de intentos que lo consiguen (sin pasar del límite de pasos). */
  success: number
  /** Media de cada moneda u omen gastado por intento (nombre del juego). */
  uses: Record<string, number>
  /** Pasos de la receta, en el orden en que aparecen por primera vez. */
  recipe: { label: string; why: string; avg: number }[]
  stuck?: string
  /** Proporción de intentos que pierden un mod que el objeto ya tenía (ahí se da por estropeado y se para). */
  ruined: number
}

/** Simula la estrategia muchas veces con las reglas del motor. */
export function simulatePlan(
  db: CraftDb,
  start: CraftItem,
  goals: CraftGoal[],
  v: PlanVariant,
  trials = 400,
  rng: Rng = Math.random,
  maxSteps = 250,
): PlanResult {
  const uses: Record<string, number> = {}
  const recipe = new Map<string, { label: string; why: string; n: number; first: number }>()
  let ok = 0
  let ruined = 0
  let stuck: string | undefined
  // Lo que ya tiene el objeto es difícil de volver a sacar: si se pierde, el intento se da por fallido.
  const had = goals.filter((g) => start.mods.some((m) => meets(db, start, m, g)))
  for (let n = 0; n < trials; n++) {
    let item = start
    for (let step = 0; step < maxSteps; step++) {
      const s = nextStep(db, item, goals, v)
      if (s.kind === 'done') {
        ok++
        break
      }
      if (s.kind === 'stuck') {
        if (step === 0) stuck = s.why
        break
      }
      const label = stepLabel(db, item, s)
      try {
        item = applyStep(db, item, s, rng)
      } catch (e) {
        if (!(e instanceof CraftError)) throw e
        if (step === 0) stuck = e.message
        break
      }
      if (s.kind === 'cur') {
        const cn = currencyName(s.cur, db.bases.get(item.base))
        uses[cn] = (uses[cn] ?? 0) + 1
        for (const o of s.omens) uses[OMEN_EN[o]] = (uses[OMEN_EN[o]] ?? 0) + 1
      } else if (s.kind === 'ess') uses[s.ess.name] = (uses[s.ess.name] ?? 0) + 1
      if (s.kind !== 'reveal') {
        const r = recipe.get(label)
        if (r) r.n++
        else recipe.set(label, { label, why: s.why, n: 1, first: step })
      }
      if (had.some((g) => !item.mods.some((m) => meets(db, item, m, g)))) {
        ruined++
        break
      }
    }
  }
  for (const k in uses) uses[k] /= trials
  return {
    variant: v,
    success: ok / trials,
    uses,
    recipe: [...recipe.values()].sort((a, b) => a.first - b.first).map((r) => ({ label: r.label, why: r.why, avg: r.n / trials })),
    stuck: ok ? undefined : stuck,
    ruined: ruined / trials,
  }
}

/** Coste medio con precios en exaltadas (los que falten no cuentan). */
export function planCost(r: PlanResult, prices: Record<string, number>): { cost: number; missing: string[] } {
  let cost = 0
  const missing: string[] = []
  for (const [k, n] of Object.entries(r.uses)) {
    if (prices[k] == null) missing.push(k)
    else cost += n * prices[k]
  }
  return { cost, missing }
}
