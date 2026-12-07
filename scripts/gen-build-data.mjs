// Genera los datos para exportar builds de PoB al planificador de builds del juego (.build):
// el árbol de PoB usa el número del nodo (PassiveSkillGraphId) y el .build, su Id de texto ("projectiles18").
//   node scripts/gen-build-data.mjs ["C:/ruta/a/Path of Exile 2"]
// Escribe src/shared/data/passive-ids.json. Volver a ejecutarlo en cada parche.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const GAME = process.argv[2] ?? 'C:/Program Files (x86)/Steam/steamapps/common/Path of Exile 2'
const WORK = path.join(ROOT, '.gamedata/passives')
fs.mkdirSync(WORK, { recursive: true })
fs.writeFileSync(
  path.join(WORK, 'config.json'),
  JSON.stringify({ steam: GAME, translations: ['English'], tables: [{ name: 'PassiveSkills', columns: ['Id', 'PassiveSkillGraphId'] }] }),
)
const r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules/pathofexile-dat/dist/cli/run.js')], { cwd: WORK, stdio: 'inherit' })
if (r.status !== 0) process.exit(r.status ?? 1)

const rows = JSON.parse(fs.readFileSync(path.join(WORK, 'tables/English/PassiveSkills.json'), 'utf8'))
const out = {}
for (const row of rows) if (row.PassiveSkillGraphId && row.Id) out[row.PassiveSkillGraphId] = row.Id
fs.writeFileSync(path.join(ROOT, 'src/shared/data/passive-ids.json'), JSON.stringify(out))
console.log(`passive-ids.json: ${Object.keys(out).length} nodos`)
