// Genera el diccionario oficial inglés -> español de PoE2 a partir de los archivos del juego (Steam):
// nombres de objetos, únicos, gemas, pasivas, zonas, clases, textos de la interfaz del juego y las
// descripciones de los mods. La app lo usa para enseñar el contenido del juego en español con el texto
// exacto del juego (nunca traducciones propias).
//   node scripts/gen-i18n-data.mjs ["C:/ruta/a/Path of Exile 2"]
// Escribe src/shared/data/i18n/es-game.json. Volver a ejecutarlo en cada parche.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { FileLoader } from 'pathofexile-dat/bundles.js'
import { SteamBundleLoader } from '../node_modules/pathofexile-dat/dist/cli/bundle-loaders.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const GAME = process.argv[2] ?? 'C:/Program Files (x86)/Steam/steamapps/common/Path of Exile 2'
const WORK = path.join(ROOT, '.gamedata/i18n')
const OUT = path.join(ROOT, 'src/shared/data/i18n')

// ---------- 1. Tablas en inglés y español (mismas filas en los dos idiomas) ----------
const TABLES = {
  BaseItemTypes: ['Id', 'Name'],
  Words: ['Text', 'Text2'],
  PassiveSkills: ['Id', 'Name'],
  WorldAreas: ['Id', 'Name'],
  ItemClasses: ['Id', 'Name'],
  ClientStrings: ['Id', 'Text'],
  ActiveSkills: ['Id', 'DisplayedName'],
  Characters: ['Id', 'Name'],
  Ascendancy: ['Id', 'Name'],
}
fs.mkdirSync(WORK, { recursive: true })
fs.writeFileSync(
  path.join(WORK, 'config.json'),
  JSON.stringify({ steam: GAME, translations: ['English', 'Spanish'], tables: Object.entries(TABLES).map(([name, columns]) => ({ name, columns })) }),
)
const r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules/pathofexile-dat/dist/cli/run.js')], { cwd: WORK, stdio: 'inherit' })
if (r.status !== 0) process.exit(r.status ?? 1)
const T = (lang, n) => JSON.parse(fs.readFileSync(path.join(WORK, 'tables', lang, n + '.json'), 'utf8'))

/** Texto visible de una cadena del juego: [Clave|Texto] -> Texto, sin etiquetas de formato. */
const vis = (t) =>
  String(t ?? '')
    .replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2')
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/<[^>]*>\{\{([^}]*)\}\}/g, '$1')
    .replace(/<[^>]*>\{([^}]*)\}/g, '$1')
    .trim()

/** Pares inglés -> español de una columna (solo los que cambian). */
function pairs(table, col) {
  const en = T('English', table)
  const es = T('Spanish', table)
  const out = {}
  en.forEach((row, k) => {
    const a = vis(row[col])
    const b = vis(es[k]?.[col])
    if (a && b && a !== b && !(a in out)) out[a] = b
  })
  return out
}

const names = {
  ...pairs('ItemClasses', 'Name'),
  ...pairs('WorldAreas', 'Name'),
  ...pairs('PassiveSkills', 'Name'),
  ...pairs('ActiveSkills', 'DisplayedName'),
  ...pairs('Characters', 'Name'),
  ...pairs('Ascendancy', 'Name'),
  ...pairs('Words', 'Text2'),
  ...pairs('BaseItemTypes', 'Name'),
}
// Textos de la interfaz del juego por Id (para usar los términos exactos en la app).
const clientEn = T('English', 'ClientStrings')
const clientEs = T('Spanish', 'ClientStrings')
const client = {}
clientEn.forEach((row, k) => {
  const a = vis(row.Text)
  const b = vis(clientEs[k]?.Text)
  if (a && b && a.length < 120) client[row.Id] = [a, b]
})

// ---------- 2. Descripciones de los mods (.csd, UTF-16) ----------
const loader = await FileLoader.create(new SteamBundleLoader(GAME))
const CSD = [
  'stat_descriptions', 'passive_skill_stat_descriptions', 'gem_stat_descriptions', 'skill_stat_descriptions',
  'active_skill_gem_stat_descriptions', 'meta_gem_stat_descriptions', 'map_stat_descriptions', 'endgame_map_stat_descriptions',
  'tablet_stat_descriptions', 'utility_flask_buff_stat_descriptions', 'sanctum_relic_stat_descriptions', 'atlas_stat_descriptions',
  'expedition_relic_stat_descriptions', 'character_panel_stat_descriptions', 'advanced_mod_stat_descriptions',
]
const variantRe = /^\s*(\S+(?:\s+\S+)*?)\s+"((?:[^"\\]|\\.)*)"(.*)$/
/** Plantilla del mod: [Clave|Texto] -> Texto y {0:+d} -> {0:+} (se conserva el signo forzado). */
const tpl = (t) =>
  vis(t)
    .replace(/\{(\d+)(?::([^}]*))?\}/g, (_, n, f) => `{${n}${f && f.includes('+') ? ':+' : ''}}`)
    .replace(/\\n/g, '\n')
const mods = new Map()
for (const name of CSD) {
  let bin
  try {
    bin = await loader.getFileContents(`Data/StatDescriptions/${name}.csd`)
  } catch {
    continue
  }
  const lines = new TextDecoder('utf-16le').decode(bin).replace(/^\uFEFF/, '').split(/\r?\n/)
  let i = 0
  while (i < lines.length) {
    if (lines[i].trim() !== 'description') { i++; continue }
    i += 2
    const langs = {}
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
          if (m) vars.push(m[2])
        }
        langs[lang] = vars
      }
      i++
    }
    const en = langs.English ?? []
    const es = langs.Spanish ?? []
    if (en.length !== es.length) continue
    en.forEach((t, k) => {
      const a = tpl(t)
      const b = tpl(es[k])
      if (a && b && a !== b && !mods.has(a)) mods.set(a, b)
    })
  }
}

fs.mkdirSync(OUT, { recursive: true })
const data = { names, client, mods: Object.fromEntries(mods) }
fs.writeFileSync(path.join(OUT, 'es-game.json'), JSON.stringify(data))
console.log(`nombres ${Object.keys(names).length} · textos ${Object.keys(client).length} · mods ${mods.size} · ${(fs.statSync(path.join(OUT, 'es-game.json')).size / 1048576).toFixed(1)} MB`)
