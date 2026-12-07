// Saca los iconos oficiales de cada tipo de pestaña del alijo (los de la lista de pestañas del juego) de
// los archivos de PoE2 de Steam.
//   node scripts/gen-stash-icons.mjs ["C:/ruta/a/Path of Exile 2"]
// Escribe src/renderer/src/assets/stash/<tipo>.png (Pillow: python -m pip install pillow).
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { FileLoader } from 'pathofexile-dat/bundles.js'
import { SteamBundleLoader } from '../node_modules/pathofexile-dat/dist/cli/bundle-loaders.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const GAME = process.argv[2] ?? 'C:/Program Files (x86)/Steam/steamapps/common/Path of Exile 2'
const WORK = path.join(ROOT, '.gamedata-art/stash')
const OUT = path.join(ROOT, 'src/renderer/src/assets/stash')
const DIR = 'art/textures/interface/2d/2dart/uiimages/ingame/mtx/'
// Tipo de pestaña -> icono del juego.
const ICONS = {
  premium: 'premiumtabicon', quad: 'quadtabicon', currency: 'currencytabicon', essence: 'essencetabicon',
  fragment: 'fragmenttabicon', map: 'maptabicon', delirium: 'deliriumtabicon', breach: 'breachtabicon',
  ritual: 'ritualtabicon', expedition: 'expeditiontabicon', socketable: 'socketabletabicon', unique: 'uniquetabicon',
  abyss: 'abysstabicon', relic: 'relicstash/relictabicon',
}

fs.mkdirSync(WORK, { recursive: true })
fs.mkdirSync(OUT, { recursive: true })
const loader = await FileLoader.create(new SteamBundleLoader(GAME))
const jobs = []
for (const [kind, file] of Object.entries(ICONS)) {
  const local = path.join(WORK, kind + '.dds')
  fs.writeFileSync(local, await loader.getFileContents(DIR + file + '.dds'))
  jobs.push([local, path.join(OUT, kind + '.png')])
}
const py = `import sys, json
from PIL import Image
for src, dst in json.loads(sys.argv[1]):
    im = Image.open(src); im.load(); im = im.convert('RGBA')
    box = im.getbbox()
    if box: im = im.crop(box)
    im.save(dst, optimize=True)
`
const r = spawnSync('python', ['-I', '-c', py, JSON.stringify(jobs)], { stdio: 'inherit' })
if (r.status !== 0) process.exit(r.status ?? 1)
console.log(`${jobs.length} iconos en ${path.relative(ROOT, OUT)}`)
