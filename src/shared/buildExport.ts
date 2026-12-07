// Build de Path of Building -> archivo .build del planificador de builds del juego (formato oficial,
// Version 1: https://www.pathofexile.com/developer/docs/game). Puro y sin dependencias para poder testearlo:
// el XML de PoB es regular y se lee con expresiones regulares.
import type { BuildFile } from './buildPlan'

/** Atributos de una etiqueta: `a="1" b="x"` -> { a: '1', b: 'x' }. */
function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of tag.matchAll(/([\w:-]+)="([^"]*)"/g)) out[m[1]] = unescapeXml(m[2])
  return out
}
export const unescapeXml = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')

/** Contenido de cada <tag …>…</tag> (o <tag …/>) con sus atributos. */
function elements(xml: string, tag: string): { a: Record<string, string>; body: string }[] {
  const re = new RegExp(`<${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${tag}>)`, 'g')
  return [...xml.matchAll(re)].map((m) => ({ a: attrs(m[1]), body: m[2] ?? '' }))
}

/** Hueco de PoB -> hueco del inventario del juego (con su posición para frascos y talismanes). */
const SLOT: Record<string, { id: string; x?: number }> = {
  'Weapon 1': { id: 'Weapon1' },
  'Weapon 2': { id: 'Offhand1' },
  'Weapon 1 Swap': { id: 'Weapon2' },
  'Weapon 2 Swap': { id: 'Offhand2' },
  Helmet: { id: 'Helm1' },
  'Body Armour': { id: 'BodyArmour1' },
  Gloves: { id: 'Gloves1' },
  Boots: { id: 'Boots1' },
  Amulet: { id: 'Amulet1' },
  'Ring 1': { id: 'Ring1' },
  'Ring 2': { id: 'Ring2' },
  'Ring 3': { id: 'Ring3' },
  Belt: { id: 'Belt1' },
  'Flask 1': { id: 'Flask1', x: 0 },
  'Flask 2': { id: 'Flask1', x: 1 },
  'Charm 1': { id: 'Charm1', x: 0 },
  'Charm 2': { id: 'Charm1', x: 1 },
  'Charm 3': { id: 'Charm1', x: 2 },
}

/** Líneas de PoB que no son mods (propiedades del objeto). */
const META =
  /^(Rarity|Unique ID|Item Level|LevelReq|Level|Quality|Sockets|Rune|Implicits|Prefix|Suffix|Selected Variant|Variant|Has Alt Variant\w*|League|Source|Requires|Radius|Limited to|Catalyst|CatalystQuality|Talisman Tier|Armour|Evasion|Energy Shield|Ward|Spirit|\w*BasePercentile|Influence|Crafted|Shaper|Elder|Corrupted|Mirrored|Split|Unmodifiable|Fractured|Synthesised|Desecrated|Sanctified)\b.*$/i

/** Texto de un objeto de PoB -> { único } o { base + mods numerados } como los escribe el planificador. */
export function itemForPlanner(raw: string): { unique_name?: string; additional_text?: string } | null {
  const lines = unescapeXml(raw.replace(/<[^>]+\/>/g, ''))
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const ri = lines.findIndex((l) => /^Rarity:/i.test(l))
  if (ri < 0) return null
  const rarity = lines[ri].split(':')[1].trim().toUpperCase()
  const rest = lines.slice(ri + 1)
  if (rarity === 'UNIQUE') return rest[0] ? { unique_name: rest[0] } : null
  // Raro: nombre y base; mágico/normal: solo la base (con afijos en el nombre).
  const base = rarity === 'RARE' ? rest[1] : rest[0]
  const mods = rest
    .slice(rarity === 'RARE' ? 2 : 1)
    .map((l) => l.replace(/^(?:\{[^}]*\})+/, '').trim())
    .filter((l) => l && !META.test(l) && !/^-+$/.test(l))
  if (!base) return null
  return { additional_text: [base, ...mods.map((m, i) => `${i + 1}. ${m}`)].join('\n') }
}

export interface ExportOptions {
  name: string
  author?: string
  link?: string
  description?: string
  /** Número del nodo de PoB -> Id del nodo del juego (src/shared/data/passive-ids.json). */
  passiveIds: Record<string, string>
}

export interface ExportResult {
  build: BuildFile
  /** Lo que no se pudo pasar (para avisar al usuario). */
  skipped: { passives: number; gems: number; items: number }
}

/** Convierte el XML de una build de PoB al formato del planificador de builds del juego. */
export function pobToBuild(xml: string, o: ExportOptions): ExportResult {
  const skipped = { passives: 0, gems: 0, items: 0 }

  // --- árbol: la especificación activa ---
  const tree = elements(xml, 'Tree')[0]
  const specs = elements(tree?.body ?? xml, 'Spec')
  const spec = specs[Math.max(0, Number(tree?.a.activeSpec ?? 1) - 1)] ?? specs[0]
  const setOf = new Map<string, number>()
  for (const w of [1, 2]) for (const ws of elements(spec?.body ?? '', `WeaponSet${w}`)) for (const n of (ws.a.nodes ?? '').split(',')) if (n) setOf.set(n, w)
  const passives: BuildFile['passives'] = []
  for (const n of (spec?.a.nodes ?? '').split(',').filter(Boolean)) {
    const id = o.passiveIds[n]
    if (!id) {
      skipped.passives++
      continue
    }
    const w = setOf.get(n)
    passives.push(w ? { id, weapon_set: w } : { id })
  }

  // --- gemas: el grupo de habilidades activo ---
  const skillsXml = elements(xml, 'Skills')[0]
  const sets = elements(skillsXml?.body ?? '', 'SkillSet')
  const setXml = sets.length ? (sets.find((s) => s.a.id === skillsXml?.a.activeSkillSet) ?? sets[0]).body : (skillsXml?.body ?? '')
  const skills: NonNullable<BuildFile['skills']> = []
  for (const g of elements(setXml, 'Skill')) {
    if (g.a.enabled === 'false' || g.a.source) continue // grupos desactivados u otorgados por objetos
    const gems = elements(g.body, 'Gem').filter((x) => x.a.enabled !== 'false')
    const ids = gems.map((x) => x.a.gemId).filter((id): id is string => !!id)
    skipped.gems += gems.length - ids.length
    const supports = ids.filter((id) => /SupportGem/i.test(id))
    const actives = ids.filter((id) => !/SupportGem/i.test(id))
    actives.forEach((id, i) => skills.push(i === 0 && supports.length ? { id, support_skills: supports.map((s) => ({ id: s })) } : { id }))
  }

  // --- equipo: el conjunto de objetos activo ---
  const itemsXml = elements(xml, 'Items')[0]
  const byId = new Map(elements(itemsXml?.body ?? '', 'Item').map((it) => [it.a.id, it.body]))
  const itemSets = elements(itemsXml?.body ?? '', 'ItemSet')
  const itemSet = itemSets.find((s) => s.a.id === itemsXml?.a.activeItemSet) ?? itemSets[0]
  const inventory_slots: NonNullable<BuildFile['inventory_slots']> = []
  for (const s of elements(itemSet?.body ?? '', 'Slot')) {
    const slot = SLOT[s.a.name]
    const raw = byId.get(s.a.itemId)
    if (!slot || !raw || s.a.itemId === '0') continue
    const it = itemForPlanner(raw)
    if (!it) {
      skipped.items++
      continue
    }
    inventory_slots.push({ inventory_id: slot.id, slot_x: slot.x ?? 0, slot_y: 0, ...it })
  }

  const build: BuildFile = { name: o.name.slice(0, 120) || 'Build' }
  if (o.author) build.author = o.author
  if (o.link) build.link = o.link
  if (o.description) build.description = o.description
  if (spec?.a.ascendancyInternalId) build.ascendancy = spec.a.ascendancyInternalId
  build.passives = passives
  build.skills = skills
  build.inventory_slots = inventory_slots
  return { build, skipped }
}

/** Nombre de archivo válido en Windows para el .build. */
export const buildFileName = (name: string) =>
  (name.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Build') + '.build'
