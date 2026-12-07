// Saca las ilustraciones de clases y ascendencias (las del centro del árbol de pasivas) de los
// archivos de PoE2 de Steam.
//   node scripts/gen-class-art.mjs ["C:/ruta/a/Path of Exile 2"]
// Escribe src/renderer/public/classes/*.webp (Pillow: python -m pip install pillow) y
// src/shared/data/classArt.json ({ nombre de clase o ascendencia: archivo }).
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { FileLoader } from 'pathofexile-dat/bundles.js'
import { SteamBundleLoader } from '../node_modules/pathofexile-dat/dist/cli/bundle-loaders.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const GAME = process.argv[2] ?? 'C:/Program Files (x86)/Steam/steamapps/common/Path of Exile 2'
const WORK = path.join(ROOT, '.gamedata-art/classes')
const OUT_IMG = path.join(ROOT, 'src/renderer/public/classes')
const OUT_JSON = path.join(ROOT, 'src/shared/data/classArt.json')

fs.mkdirSync(WORK, { recursive: true })
fs.writeFileSync(
  path.join(WORK, 'config.json'),
  JSON.stringify({
    steam: GAME,
    translations: ['English'],
    tables: [
      { name: 'Ascendancy', columns: ['Id', 'Name', 'PassiveTreeImage', 'Disabled'] },
      { name: 'Characters', columns: ['Id', 'Name', 'PassiveTreeImage'] },
    ],
  }),
)
const r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules/pathofexile-dat/dist/cli/run.js')], { cwd: WORK, stdio: 'inherit' })
if (r.status !== 0) process.exit(r.status ?? 1)
const T = (n) => JSON.parse(fs.readFileSync(path.join(WORK, 'tables/English', n + '.json'), 'utf8'))

const map = {}
const want = new Map() // dds -> webp
const add = (name, dds) => {
  if (!name || !dds || /^\[/.test(name)) return
  const file = path.basename(dds).replace(/\.dds$/i, '') + '.webp'
  map[name] ??= file
  want.set(dds, file)
}
for (const c of T('Characters')) add(c.Name, c.PassiveTreeImage)
for (const a of T('Ascendancy')) if (!a.Disabled) add(a.Name, a.PassiveTreeImage)

const loader = await FileLoader.create(new SteamBundleLoader(GAME))
const jobs = []
for (const [dds, webp] of want) {
  const local = path.join(WORK, webp.replace(/\.webp$/, '.dds'))
  if (!fs.existsSync(local)) {
    try {
      fs.writeFileSync(local, await loader.getFileContents(dds))
    } catch {
      continue
    }
  }
  jobs.push({ src: local, dst: path.join(OUT_IMG, webp) })
}
fs.mkdirSync(OUT_IMG, { recursive: true })
fs.writeFileSync(path.join(WORK, 'jobs.json'), JSON.stringify(jobs))
const py = spawnSync('python', ['-I', path.join(ROOT, 'scripts/dds-to-webp.py'), path.join(WORK, 'jobs.json'), '--portrait'], { stdio: 'inherit' })
if (py.status !== 0) process.exit(py.status ?? 1)
// Las clases que aún no están en el juego comparten la misma imagen de relleno: fuera.
const byHash = new Map()
for (const f of fs.readdirSync(OUT_IMG)) {
  const h = createHash('sha1').update(fs.readFileSync(path.join(OUT_IMG, f))).digest('hex')
  byHash.set(h, [...(byHash.get(h) ?? []), f])
}
for (const files of byHash.values()) if (files.length > 1) for (const f of files) fs.rmSync(path.join(OUT_IMG, f))
const ok = new Set(fs.readdirSync(OUT_IMG))
for (const [n, f] of Object.entries(map)) if (!ok.has(f)) delete map[n]
fs.writeFileSync(OUT_JSON, JSON.stringify(map, null, 1))
console.log(`${Object.keys(map).length} clases/ascendencias, ${ok.size} imágenes`)
