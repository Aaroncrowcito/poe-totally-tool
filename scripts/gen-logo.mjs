// Dibuja el icono y el logo de PoE Totally Tool en SVG (build/icon.svg y build/logo.svg).
// Inspirado en el logo que propuso un amigo del proyecto: monograma "TT" de metal con un rombo rojo,
// alas y el nombre debajo. Vectorial y simplificado para que el icono se lea a 16 px.
//   node scripts/gen-logo.mjs           -> SVG
//   npx electron scripts/render-logo.mjs -> PNG (icono de la app, bandeja y logo del README)
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'build')
mkdirSync(OUT, { recursive: true })

const DEFS = `
  <linearGradient id="steel" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#f4efe6"/>
    <stop offset="0.42" stop-color="#cbc4b8"/>
    <stop offset="0.5" stop-color="#8d857a"/>
    <stop offset="1" stop-color="#5a534b"/>
  </linearGradient>
  <linearGradient id="steelEdge" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#9a6b5e"/>
    <stop offset="1" stop-color="#3b1410"/>
  </linearGradient>
  <radialGradient id="ruby" cx="0.4" cy="0.35" r="0.75">
    <stop offset="0" stop-color="#ff7a62"/>
    <stop offset="0.45" stop-color="#d0211a"/>
    <stop offset="1" stop-color="#5c0806"/>
  </radialGradient>
  <radialGradient id="ember" cx="0.5" cy="0.5" r="0.5">
    <stop offset="0" stop-color="#c0261c" stop-opacity="0.55"/>
    <stop offset="1" stop-color="#c0261c" stop-opacity="0"/>
  </radialGradient>`

/** Monograma "TT" (una sola barra con dos troncos) con el rombo rojo, en una caja de 256x256. */
const MONOGRAM = `
  <g stroke="#140b09" stroke-width="5" stroke-linejoin="round" paint-order="stroke">
    <!-- barra superior con remates en punta -->
    <path fill="url(#steel)" d="M30 58 L226 58 L212 74 L212 90 L196 84 L60 84 L44 90 L44 74 Z"/>
    <!-- troncos con pies ensanchados -->
    <path fill="url(#steel)" d="M84 84 L108 84 L106 178 L120 198 L72 198 L86 178 Z"/>
    <path fill="url(#steel)" d="M148 84 L172 84 L170 178 L184 198 L136 198 L150 178 Z"/>
    <!-- punta central bajo la barra -->
    <path fill="url(#steel)" d="M116 84 L140 84 L128 104 Z"/>
  </g>
  <!-- rombo rojo con su engaste -->
  <path d="M128 112 L150 140 L128 168 L106 140 Z" fill="#140b09"/>
  <path d="M128 116 L147 140 L128 164 L109 140 Z" fill="url(#steel)"/>
  <path d="M128 123 L141 140 L128 157 L115 140 Z" fill="url(#ruby)" stroke="#2a0705" stroke-width="1.5"/>
  <path d="M128 126 L134 136 L128 133 L122 136 Z" fill="#ffd2c4" opacity="0.55"/>`

// ---------- icono: monograma sobre un escudo oscuro redondeado ----------
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <defs>${DEFS}
    <radialGradient id="bg" cx="0.5" cy="0.45" r="0.7">
      <stop offset="0" stop-color="#3a1612"/>
      <stop offset="0.6" stop-color="#160d0b"/>
      <stop offset="1" stop-color="#0a0706"/>
    </radialGradient>
  </defs>
  <rect x="6" y="6" width="244" height="244" rx="52" fill="url(#bg)" stroke="#5a2a20" stroke-width="4"/>
  <rect x="16" y="16" width="224" height="224" rx="44" fill="none" stroke="url(#steelEdge)" stroke-width="2" opacity="0.7"/>
  <circle cx="128" cy="140" r="70" fill="url(#ember)"/>
  ${MONOGRAM}
</svg>
`

// ---------- logo: "PoE", monograma con alas y "TOTALLY TOOL" ----------
/** Ala izquierda: plumas en forma de hoja que salen del emblema hacia arriba y afuera. */
function wing() {
  const feathers = []
  for (let k = 0; k < 5; k++) {
    const rootX = 560 - k * 10
    const rootY = 245 + k * 24
    const tipX = 230 + k * 30
    const tipY = 150 + k * 50
    const thick = 26 - k * 3
    feathers.push(
      `<path d="M${rootX} ${rootY} Q ${(rootX + tipX) / 2} ${tipY - 40 + k * 8} ${tipX} ${tipY} Q ${(rootX + tipX) / 2 + 20} ${tipY + 10 + k * 4} ${rootX} ${rootY + thick} Z"/>`,
    )
  }
  return `<g fill="url(#steel)" stroke="#140b09" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${feathers.join('')}</g>`
}

const FONT = `'Fontin SmallCaps', 'Fontin', 'Cinzel', Georgia, serif`
const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 600" width="1200" height="600">
  <defs>${DEFS}</defs>
  <ellipse cx="600" cy="300" rx="280" ry="190" fill="url(#ember)"/>
  ${wing()}
  <g transform="translate(1200 0) scale(-1 1)">${wing()}</g>
  <!-- marco en punta detrás del emblema -->
  <path d="M600 138 L762 300 L600 462 L438 300 Z" fill="#1a0e0b" stroke="url(#steelEdge)" stroke-width="6" stroke-linejoin="round"/>
  <path d="M600 166 L734 300 L600 434 L466 300 Z" fill="#2a0f0c" stroke="#140b09" stroke-width="3"/>
  <g transform="translate(453 153) scale(1.15)">${MONOGRAM}</g>
  <text x="600" y="116" text-anchor="middle" font-family="${FONT}" font-size="72" font-weight="700"
        fill="url(#steel)" stroke="#140b09" stroke-width="5" paint-order="stroke" letter-spacing="2">PoE</text>
  <!-- cinta del nombre -->
  <path d="M150 505 L230 470 L970 470 L1050 505 L970 540 L230 540 Z" fill="#1a0e0b" stroke="url(#steelEdge)" stroke-width="5" stroke-linejoin="round"/>
  <path d="M110 505 L150 492 L150 518 Z M1090 505 L1050 492 L1050 518 Z" fill="url(#ruby)" stroke="#140b09" stroke-width="2"/>
  <text x="600" y="530" text-anchor="middle" font-family="${FONT}" font-size="74" font-weight="700"
        fill="url(#steel)" stroke="#140b09" stroke-width="5" paint-order="stroke" letter-spacing="6">Totally Tool</text>
</svg>
`

writeFileSync(path.join(OUT, 'icon.svg'), icon)
writeFileSync(path.join(OUT, 'logo.svg'), logo)
writeFileSync(path.join(ROOT, 'src/renderer/src/assets/ui/logo-mark.svg'), icon)
console.log('build/icon.svg y build/logo.svg')
