// Importa la guía de leveo de PoE2, iconos, pistas y layouts de Exile UI
// (https://github.com/Lailloken/Exile-UI, licencia MIT, © 2022 Lailloken).
//
// Uso: node scripts/import-exile-ui.mjs <carpeta con una copia de Exile-UI> [commit]
// La carpeta debe tener la misma estructura que el repositorio (data/, img/).

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const [, , src, commit = 'unknown'] = process.argv
if (!src || !existsSync(src)) {
  console.error('Uso: node scripts/import-exile-ui.mjs <carpeta de Exile-UI> [commit]')
  process.exit(1)
}

const root = resolve(import.meta.dirname, '..')
const dataOut = join(root, 'src/shared/data/exile-ui')
const publicOut = join(root, 'src/renderer/public/exile-ui')

const paths = {
  guide: join(src, 'data/english/[leveltracker] default guide 2.json'),
  areas: join(src, 'data/english/[leveltracker] areas 2.json'),
  icons: join(src, 'img/GUI/leveling tracker'),
  hints: join(src, 'img/GUI/leveling tracker/hints 2'),
  layouts: join(src, 'img/GUI/act-decoder/zones 2'),
  license: join(src, 'LICENSE.md'),
}
for (const [k, p] of Object.entries(paths)) {
  if (!existsSync(p)) throw new Error(`Falta ${k}: ${p}`)
}

// Valida que los JSON se pueden leer antes de copiar nada.
const guide = JSON.parse(readFileSync(paths.guide, 'utf8'))
const areas = JSON.parse(readFileSync(paths.areas, 'utf8'))
if (!Array.isArray(guide) || !Array.isArray(areas)) throw new Error('Formato inesperado')

rmSync(dataOut, { recursive: true, force: true })
rmSync(publicOut, { recursive: true, force: true })
for (const d of [dataOut, join(publicOut, 'icons'), join(publicOut, 'hints'), join(publicOut, 'layouts')]) {
  mkdirSync(d, { recursive: true })
}

writeFileSync(join(dataOut, 'guide.json'), JSON.stringify(guide))
writeFileSync(join(dataOut, 'areas.json'), JSON.stringify(areas))

const copyDir = (from, to, filter) => {
  const names = readdirSync(from, { withFileTypes: true })
    .filter((d) => d.isFile() && filter.test(d.name))
    .map((d) => d.name)
  for (const n of names) copyFileSync(join(from, n), join(to, n))
  return names
}

const icons = copyDir(paths.icons, join(publicOut, 'icons'), /\.png$/i)
const hints = copyDir(paths.hints, join(publicOut, 'hints'), /\.(jpg|png)$/i)
const layouts = copyDir(paths.layouts, join(publicOut, 'layouts'), /\.(jpg|png)$/i)

writeFileSync(
  join(dataOut, 'assets.json'),
  JSON.stringify({
    icons: icons.map((n) => n.replace(/\.png$/i, '')),
    hints: hints.map((n) => n),
    layouts: layouts.map((n) => n),
  }),
)

const license = readFileSync(paths.license, 'utf8')
const notice = `Contenido de la guía de leveo, iconos, pistas y layouts de zonas importado de
Exile UI (https://github.com/Lailloken/Exile-UI), commit ${commit}.
La guía de PoE2 deriva originalmente de la guía de campaña de u/xebtria:
https://www.reddit.com/r/PathOfExile2/comments/1hy70wg/poe2_campaign_walkthrough_guide/

Licencia original de Exile UI:

${license}`
writeFileSync(join(dataOut, 'LICENSE-exile-ui.md'), notice)
writeFileSync(join(publicOut, 'LICENSE-exile-ui.md'), notice)

console.log(`Importado: guía (${guide.flat().length} páginas), ${areas.flat().length} zonas, ${icons.length} iconos, ${hints.length} pistas, ${layouts.length} layouts`)
