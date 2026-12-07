// Genera los datos del módulo Regex a partir de los archivos del juego (PoE2 de Steam).
//   node scripts/gen-regex-data.mjs ["C:/ruta/a/Path of Exile 2"]
// Lee las tablas Mods/Stats/BaseItemTypes/ClientStrings y las descripciones de stats en
// inglés y español, y escribe src/shared/data/regex/{en,es}.json. Volver a ejecutarlo en cada parche.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { FileLoader } from 'pathofexile-dat/bundles.js'
import { SteamBundleLoader } from '../node_modules/pathofexile-dat/dist/cli/bundle-loaders.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const GAME = process.argv[2] ?? 'C:/Program Files (x86)/Steam/steamapps/common/Path of Exile 2'
const WORK = path.join(ROOT, '.gamedata')
const OUT = path.join(ROOT, 'src/shared/data/regex')
const LANGS = { en: { table: 'English', csd: null }, es: { table: 'Spanish', csd: 'Spanish' } }

// ---------- 1. Tablas ----------
fs.mkdirSync(WORK, { recursive: true })
fs.writeFileSync(
  path.join(WORK, 'config.json'),
  JSON.stringify({
    steam: GAME,
    translations: ['English', 'Spanish'],
    tables: [
      { name: 'Mods', columns: ['Id', 'Domain', 'GenerationType', 'Stat1', 'Stat2', 'Stat3', 'Stat4', 'Stat5', 'Stat6', 'Level', 'SpawnWeight_Tags', 'SpawnWeight_Values'] },
      { name: 'Stats', columns: ['Id'] },
      { name: 'Tags', columns: ['Id'] },
      { name: 'BaseItemTypes', columns: ['Id', 'Name', 'ItemClass', 'DropLevel', 'ModDomain'] },
      { name: 'ItemClasses', columns: ['Id', 'Name'] },
      { name: 'ClientStrings', columns: ['Id', 'Text'] },
    ],
  }),
)
const cli = path.join(ROOT, 'node_modules/pathofexile-dat/dist/cli/run.js')
const r = spawnSync(process.execPath, [cli], { cwd: WORK, stdio: 'inherit' })
if (r.status !== 0) process.exit(r.status ?? 1)
const tableCache = new Map()
const table = (lang, name) => {
  const k = lang + '/' + name
  if (!tableCache.has(k)) tableCache.set(k, JSON.parse(fs.readFileSync(path.join(WORK, 'tables', lang, name + '.json'), 'utf8')))
  return tableCache.get(k)
}

const Mods = table('English', 'Mods')
const Stats = table('English', 'Stats')
const Tags = table('English', 'Tags')

// ---------- 2. Descripciones de stats (.csd, UTF-16) ----------
const loader = await FileLoader.create(new SteamBundleLoader(GAME))
const csdCache = new Map()
async function loadCsd(name) {
  if (csdCache.has(name)) return csdCache.get(name)
  const bin = await loader.getFileContents(`Data/StatDescriptions/${name}.csd`)
  const text = new TextDecoder('utf-16le').decode(bin).replace(/^\uFEFF/, '')
  const parsed = parseCsd(text)
  parsed.includes = await Promise.all(parsed.includeNames.map((n) => loadCsd(n.replace(/^.*\//, '').replace(/\.csd$/, ''))))
  csdCache.set(name, parsed)
  return parsed
}

/** { byStat: Map<statId, Block> } ; Block = { stats: string[], langs: { [lang]: Variant[] } } */
function parseCsd(text) {
  const lines = text.split(/\r?\n/)
  const byStat = new Map()
  const includeNames = []
  let i = 0
  const variantRe = /^\s*(\S+(?:\s+\S+)*?)\s+"((?:[^"\\]|\\.)*)"(.*)$/
  while (i < lines.length) {
    const l = lines[i]
    const inc = l.match(/^include "(.+)"/)
    if (inc) { includeNames.push(inc[1]); i++; continue }
    if (l.trim() !== 'description') { i++; continue }
    i++
    const head = lines[i++].trim().split(/\s+/)
    const n = Number(head[0])
    const stats = head.slice(1, 1 + n)
    const block = { stats, langs: {} }
    let lang = 'English'
    while (i < lines.length && lines[i].trim() !== 'description' && !/^(include|no_description)/.test(lines[i])) {
      const t = lines[i].trim()
      const lm = t.match(/^lang "(.+)"$/)
      if (lm) { lang = lm[1]; i++; continue }
      if (/^\d+$/.test(t)) {
        const count = Number(t)
        const vars = []
        for (let k = 0; k < count; k++) {
          const m = lines[++i]?.match(variantRe)
          if (m) vars.push({ cond: m[1].trim().split(/\s+/), text: m[2], canonical: m[3].includes('canonical_line') })
        }
        block.langs[lang] = vars
      }
      i++
    }
    // Un stat puede salir en varios bloques: se prefiere el más simple (menos stats).
    for (const s of stats) if (!byStat.has(s) || byStat.get(s).stats.length > stats.length) byStat.set(s, block)
  }
  return { byStat, includeNames }
}

function findBlock(csd, stat) {
  if (csd.byStat.has(stat)) return csd.byStat.get(stat)
  for (const inc of csd.includes) {
    const b = findBlock(inc, stat)
    if (b) return b
  }
  return null
}

/** "1|#" "#|-1" "#" "1" "!0" -> ¿acepta un valor positivo típico? */
function acceptsPositive(cond) {
  if (cond === '#' || cond === '!0' || cond === '1|#') return true
  const m = cond.match(/^(-?\d+|#)\|(-?\d+|#)$/)
  if (m) return (m[1] === '#' || Number(m[1]) <= 5) && (m[2] === '#' || Number(m[2]) >= 5)
  return false
}

/** Variante para valores positivos de ese stat y "cualquiera" en los demás. */
function pickVariant(vars, idx) {
  const ok = (v) => acceptsPositive(v.cond[idx] ?? '#') && v.cond.every((c, k) => k === idx || c === '#' || c === '0' || acceptsPositive(c))
  return vars.find((v) => v.canonical && acceptsPositive(v.cond[idx] ?? '#')) ?? vars.find(ok) ?? vars.find((v) => acceptsPositive(v.cond[idx] ?? '#')) ?? vars[0]
}

/** Texto visible: quita [Clave|Texto] -> Texto y {0}/{0:+d} -> # */
function clean(t) {
  return t
    .replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2')
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/\{\d+(:[^}]*)?\}/g, '#')
    .replace(/\\n/g, '\n')
    .replace(/<[^>]*>\{\{([^}]*)\}\}/g, '$1')
    .trim()
}

/** Variante para valores negativos ("reduced" en vez de "increased"), si existe. */
function negVariant(vars, idx) {
  return vars.find((v) => /^(#|-?\d+)\|-\d+$/.test(v.cond[idx] ?? ''))
}

/** Líneas del mod. lines.alt = las mismas con la redacción de valores negativos (si cambia). */
function modLines(csd, mod, lang) {
  // Los stats *_final_from_map son las bonificaciones ocultas de las waystones (salen como propiedades, no como líneas).
  const stats = [mod.Stat1, mod.Stat2, mod.Stat3, mod.Stat4, mod.Stat5, mod.Stat6].filter((s) => s != null).map((s) => Stats[s].Id).filter((id) => !id.endsWith('_final_from_map'))
  const seen = new Set()
  const out = []
  const alt = []
  for (const s of stats) {
    const b = findBlock(csd, s)
    if (!b || seen.has(b)) continue
    seen.add(b)
    const vars = b.langs[lang] ?? b.langs.English
    if (!vars?.length) continue
    const idx = b.stats.indexOf(s)
    const v = pickVariant(vars, idx)
    out.push(...clean(v.text).split('\n'))
    alt.push(...clean((negVariant(vars, idx) ?? v).text).split('\n'))
  }
  out.alt = alt.join('\n') !== out.join('\n') ? alt : undefined
  return out
}

// ---------- 3. Conjuntos de mods ----------
const spawnTags = (m) => m.SpawnWeight_Tags.filter((_, k) => m.SpawnWeight_Values[k] > 0).map((t) => Tags[t].Id)
const GEN = { 1: 'prefix', 2: 'suffix' }

const TABLET_TYPES = {
  tower_augment_generic: 'irradiated', tower_augment_ritual: 'ritual', tower_augment_delirium: 'delirium',
  tower_augment_breach: 'breach', tower_augment_abyss: 'abyss', tower_augment_incursion: 'temple',
  tower_augment_map_boss: 'overseer', tower_augment_expedition: 'expedition',
}

function collect(filter) {
  return Mods.filter((m) => GEN[m.GenerationType] && filter(m))
}
const waystoneMods = collect((m) => m.Domain === 6 && spawnTags(m).some((t) => t.startsWith('map_key')))
const tabletMods = collect((m) => m.Domain === 34 && spawnTags(m).length > 0)
const relicMods = collect((m) => m.Domain === 8 && spawnTags(m).length > 0)

/** Agrupa tiers con el mismo texto. */
function group(mods, csd, lang, extra = () => ({})) {
  const map = new Map()
  for (const m of mods) {
    const lines = modLines(csd, m, lang)
    if (!lines.length) continue
    const key = lines.join('\n')
    const e = map.get(key) ?? { id: m.Id.replace(/\d+$/, '').replace(/_+$/, ''), gen: GEN[m.GenerationType], lines: [...lines], ...(lines.alt ? { alt: lines.alt } : {}), ...extra(m) }
    if (e.types && extra(m).types) e.types = [...new Set([...e.types, ...extra(m).types])]
    map.set(key, e)
  }
  return [...map.values()].sort((a, b) => a.lines[0].localeCompare(b.lines[0]))
}

// ---------- 4. Escribir por idioma ----------
fs.mkdirSync(OUT, { recursive: true })
for (const [code, L] of Object.entries(LANGS)) {
  const lang = L.csd ?? 'English'
  const cs = new Map(table(L.table, 'ClientStrings').map((s) => [s.Id, s.Text]))
  const str = (id) => clean(cs.get(id) ?? '')
  const classes = table(L.table, 'ItemClasses')
  const bases = table(L.table, 'BaseItemTypes')

  const mapCsd = await loadCsd('map_stat_descriptions')
  const tabletCsd = await loadCsd('tablet_stat_descriptions')
  const relicCsd = await loadCsd('sanctum_relic_stat_descriptions')
  const itemCsd = await loadCsd('stat_descriptions')

  // Mods de equipo (para el vendedor): todos los textos posibles, para que los términos sean únicos.
  const itemMods = group(collect((m) => m.Domain === 1 && spawnTags(m).length > 0), itemCsd, lang)
  const statText = (statId) => {
    const b = findBlock(itemCsd, statId)
    if (!b) return null
    const vars = b.langs[lang] ?? b.langs.English
    const idx = b.stats.indexOf(statId)
    return clean(pickVariant(vars, idx).text)
  }

  const EQUIP_CLASSES = ['Amulets', 'Rings', 'Belts', 'Wands', 'One Hand Maces', 'Sceptres', 'Bows', 'Staves', 'Two Hand Maces', 'Quarterstaves', 'Spears', 'Crossbows', 'Talismans', 'Gloves', 'Boots', 'Body Armours', 'Helmets', 'Quivers', 'Foci', 'Shields', 'Bucklers', 'Claws', 'Daggers', 'One Hand Swords', 'Two Hand Swords', 'One Hand Axes', 'Two Hand Axes', 'Flails', 'Traps']
  const classesEn = table('English', 'ItemClasses')
  const basesEn = table('English', 'BaseItemTypes')
  const isEquip = (i) => EQUIP_CLASSES.includes(classesEn[i]?.Name)
  const data = {
    lang: code,
    strings: {
      itemClass: str('ItemDisplayStringClass'),
      rarity: str('ItemDisplayStringRarity'),
      normal: str('ItemDisplayStringNormal'),
      magic: str('ItemDisplayStringMagic'),
      rare: str('ItemDisplayStringRare'),
      unique: str('ItemDisplayStringUnique'),
      itemLevel: str('ItemDisplayStringItemLevel'),
      requires: str('ItemRequirementsLabel').trim().replace(/:$/, ''),
      level: str('Level'),
      quality: str('SortMethodQuality'),
      sockets: str('ItemDisplayStringSockets'),
      corrupted: str('ItemPopupCorrupted'),
      waystoneTier: str('ItemDisplayMapTier'),
      itemRarity: str('ItemDisplayMapItemRarity'),
      packSize: str('ItemDisplayMapPack'),
      monsterRarity: str('ItemDisplayMapMonsterRarity'),
      monsterEffectiveness: str('ItemDisplayMapMonsterEffectiveness'),
      waystoneDropChance: str('ItemDisplayMapWaystoneDropChance'),
      delirious: str('MapDeliriumFogBankDescription'),
      usesRemaining: str('AtlasModUsesRemainingPlural'),
      attacksPerSecond: str('ItemDisplayWeaponAttacksPerSecond'),
    },
    stats: Object.fromEntries(
      [
        'base_movement_velocity_+%', 'base_fire_damage_resistance_%', 'base_cold_damage_resistance_%',
        'base_lightning_damage_resistance_%', 'base_chaos_damage_resistance_%', 'local_attack_speed_+%',
        'base_cast_speed_+%', 'local_physical_damage_+%', 'spell_damage_+%', 'elemental_damage_with_attack_skills_+%',
        'cold_damage_+%', 'fire_damage_+%', 'lightning_damage_+%', 'chaos_damage_+%', 'base_spirit_from_equipment', 'base_item_found_rarity_+%',
        'base_maximum_life', 'base_maximum_mana', 'additional_strength', 'additional_dexterity', 'additional_intelligence',
        'minion_skill_gem_level_+', 'melee_skill_gem_level_+', 'spell_skill_gem_level_+', 'fire_spell_skill_gem_level_+',
        'cold_spell_skill_gem_level_+', 'lightning_spell_skill_gem_level_+', 'chaos_spell_skill_gem_level_+', 'physical_spell_skill_gem_level_+',
        'projectile_skill_gem_level_+', 'attack_skill_gem_level_+',
      ].map((s) => [s, statText(s)]),
    ),
    itemMods: itemMods.map((m) => m.lines),
    itemClasses: classes.map((c, i) => ({ id: c.Id, name: c.Name, i })).filter((c) => isEquip(c.i)).map(({ i, ...c }) => c),
    waystone: group(waystoneMods, mapCsd, lang),
    tablet: group(tabletMods, tabletCsd, lang, (m) => ({
      types: spawnTags(m).includes('default') ? Object.values(TABLET_TYPES) : spawnTags(m).map((t) => TABLET_TYPES[t]).filter(Boolean),
    })),
    tabletTypes: Object.fromEntries(
      Object.entries({ irradiated: 'Irradiated', ritual: 'Ritual', delirium: 'Delirium', breach: 'Breach', abyss: 'Abyss', temple: 'Temple', overseer: 'Overseer', expedition: 'Expedition' }).map(([k, en]) => [
        k,
        bases[basesEn.findIndex((b) => b.Name === `${en} Tablet`)]?.Name ?? `${en} Tablet`,
      ]),
    ),
    relic: group(relicMods, relicCsd, lang),
    bases: bases
      .filter((b) => b.Name && b.ItemClass != null && isEquip(b.ItemClass) && !/^\[|DNT|Unused/i.test(b.Name))
      .map((b) => ({ name: b.Name, cls: classes[b.ItemClass].Id, lvl: b.DropLevel }))
      .filter((b, i, a) => a.findIndex((x) => x.name === b.name) === i),
  }
  fs.writeFileSync(path.join(OUT, `${code}.json`), JSON.stringify(data))
  console.log(code, `waystone ${data.waystone.length}, tablet ${data.tablet.length}, relic ${data.relic.length}, bases ${data.bases.length}, itemMods ${data.itemMods.length}`)
}
