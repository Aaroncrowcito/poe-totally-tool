// Saca el arte de los objetos de equipo (bases y únicos) y de la moneda de crafteo de los archivos de PoE2 de Steam.
//   node scripts/gen-item-art.mjs ["C:/ruta/a/Path of Exile 2"]
// Escribe src/renderer/public/items/*.webp (convertidos con Pillow: python -m pip install pillow)
// y src/shared/data/itemArt.json ({ bases: {nombre: archivo}, uniques: {nombre: archivo} }).
// Volver a ejecutarlo en cada parche que añada bases o únicos.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { FileLoader } from 'pathofexile-dat/bundles.js'
import { SteamBundleLoader } from '../node_modules/pathofexile-dat/dist/cli/bundle-loaders.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const GAME = process.argv[2] ?? 'C:/Program Files (x86)/Steam/steamapps/common/Path of Exile 2'
const WORK = path.join(ROOT, '.gamedata-art')
const OUT_IMG = path.join(ROOT, 'src/renderer/public/items')
const OUT_JSON = path.join(ROOT, 'src/shared/data/itemArt.json')

fs.mkdirSync(WORK, { recursive: true })
fs.writeFileSync(
  path.join(WORK, 'config.json'),
  JSON.stringify({
    steam: GAME,
    translations: ['English'],
    tables: [
      { name: 'BaseItemTypes', columns: ['Id', 'Name', 'ItemVisualIdentity'] },
      { name: 'ItemVisualIdentity', columns: ['Id', 'DDSFile'] },
      { name: 'UniqueStashLayout', columns: ['WordsKey', 'ItemVisualIdentityKey'] },
      { name: 'Words', columns: ['Text'] },
    ],
  }),
)
const cli = path.join(ROOT, 'node_modules/pathofexile-dat/dist/cli/run.js')
const r = spawnSync(process.execPath, [cli], { cwd: WORK, stdio: 'inherit' })
if (r.status !== 0) process.exit(r.status ?? 1)
const T = (n) => JSON.parse(fs.readFileSync(path.join(WORK, 'tables/English', n + '.json'), 'utf8'))
const bases = T('BaseItemTypes'), visuals = T('ItemVisualIdentity'), stash = T('UniqueStashLayout'), words = T('Words')

const GEAR = /^Metadata\/Items\/(Armours|Weapons|Rings|Amulets|Belts|Flasks|Charms|Jewels|Quivers)\//i
const fileName = (dds) => dds.replace(/^Art\/2DItems\//, '').replace(/\.dds$/i, '').replace(/[\/\\]/g, '_') + '.webp'
const map = { bases: {}, uniques: {}, currency: {} }
// Orbes, omens, esencias y huesos del simulador de crafteo.
const CRAFT = /^Metadata\/Items\/Currency\//i
const CRAFT_NAME = /\b(Orb|Omen|Essence|Jawbone|Rib|Collarbone)\b/
const want = new Map() // dds -> webp
for (const b of bases) {
  if (!GEAR.test(b.Id) || !b.Name || b.ItemVisualIdentity == null) continue
  const dds = visuals[b.ItemVisualIdentity]?.DDSFile
  if (!dds) continue
  // Varias bases con el mismo nombre (versiones antiguas): gana la primera con arte.
  map.bases[b.Name] ??= fileName(dds)
  want.set(dds, fileName(dds))
}
for (const b of bases) {
  if (!CRAFT.test(b.Id) || !b.Name || !CRAFT_NAME.test(b.Name) || b.ItemVisualIdentity == null) continue
  const dds = visuals[b.ItemVisualIdentity]?.DDSFile
  if (!dds) continue
  map.currency[b.Name] ??= fileName(dds)
  want.set(dds, fileName(dds))
}
for (const u of stash) {
  const name = words[u.WordsKey]?.Text
  const dds = visuals[u.ItemVisualIdentityKey]?.DDSFile
  if (!name || !dds) continue
  map.uniques[name] ??= fileName(dds)
  want.set(dds, fileName(dds))
}

const loader = await FileLoader.create(new SteamBundleLoader(GAME))
const ddsDir = path.join(WORK, 'dds')
fs.mkdirSync(ddsDir, { recursive: true })
const jobs = []
for (const [dds, webp] of want) {
  const local = path.join(ddsDir, webp.replace(/\.webp$/, '.dds'))
  if (!fs.existsSync(local)) {
    try {
      fs.writeFileSync(local, await loader.getFileContents(dds))
    } catch {
      continue // el arte puede no existir en este parche
    }
  }
  jobs.push({ src: local, dst: path.join(OUT_IMG, webp) })
}
fs.mkdirSync(OUT_IMG, { recursive: true })
fs.writeFileSync(path.join(WORK, 'jobs.json'), JSON.stringify(jobs))
const py = spawnSync('python', ['-I', path.join(ROOT, 'scripts/dds-to-webp.py'), path.join(WORK, 'jobs.json')], { stdio: 'inherit' })
if (py.status !== 0) process.exit(py.status ?? 1)

// Solo se apuntan los que se convirtieron bien.
const ok = new Set(fs.readdirSync(OUT_IMG))
for (const k of ['bases', 'uniques', 'currency']) for (const [n, f] of Object.entries(map[k])) if (!ok.has(f)) delete map[k][n]
fs.writeFileSync(OUT_JSON, JSON.stringify(map))
console.log(`${Object.keys(map.bases).length} bases, ${Object.keys(map.currency).length} monedas, ${Object.keys(map.uniques).length} únicos, ${ok.size} imágenes`)
