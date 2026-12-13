// Zonas de los actos que la guía de Exile UI todavía no trae (actos 5 y 6 de la 1.0), sacadas de los
// archivos del juego (Steam): id, nombre y nivel de zona. Sirven para enseñar el nombre de la zona y su
// nivel en la caja de la guía y en los cronómetros por acto.
//   node scripts/gen-acts-data.mjs ["C:/ruta/a/Path of Exile 2"]
// Escribe src/shared/data/acts-extra.json. Volver a ejecutarlo si GGG añade actos o zonas.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const GAME = process.argv[2] ?? 'C:/Program Files (x86)/Steam/steamapps/common/Path of Exile 2'
const WORK = path.join(ROOT, '.gamedata/areas')
const ACTS = [5, 6]

fs.mkdirSync(WORK, { recursive: true })
fs.writeFileSync(
  path.join(WORK, 'config.json'),
  JSON.stringify({ steam: GAME, translations: ['English'], tables: [{ name: 'WorldAreas', columns: ['Id', 'Name', 'AreaLevel', 'IsTown'] }] }),
)
const r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules/pathofexile-dat/dist/cli/run.js')], { cwd: WORK, stdio: 'inherit' })
if (r.status !== 0) process.exit(r.status ?? 1)

const rows = JSON.parse(fs.readFileSync(path.join(WORK, 'tables/English/WorldAreas.json'), 'utf8'))
const groups = ACTS.map((act) =>
  rows
    .filter((w) => new RegExp(`^G${act}_`, 'i').test(w.Id) && !/worldmap/i.test(w.Id) && !/\[DNT/i.test(w.Name))
    .map((w) => {
      const a = { id: w.Id.toLowerCase(), name: w.Name.toLowerCase() }
      if (!w.IsTown && w.AreaLevel) a.lvl = w.AreaLevel
      return a
    }),
)
fs.writeFileSync(path.join(ROOT, 'src/shared/data/acts-extra.json'), JSON.stringify(groups, null, 1) + '\n')
console.log(`acts-extra.json: ${groups.map((g, i) => `acto ${ACTS[i]}: ${g.length} zonas`).join(', ')}`)
