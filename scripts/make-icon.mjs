// Genera build/icon.png (256x256): rombo dorado sobre fondo oscuro redondeado.
// Sin dependencias: dibuja con supermuestreo y codifica el PNG con zlib.
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'

const S = 256
const SS = 4 // supermuestreo para bordes suaves
const px = Buffer.alloc(S * S * 4)

const gold = (t) => [233 - 40 * t, 200 - 50 * t, 119 - 72 * t] // degradado vertical
function sample(x, y) {
  // coordenadas normalizadas -1..1
  const u = (x / S) * 2 - 1
  const v = (y / S) * 2 - 1
  // fondo: cuadrado redondeado
  const r = 0.22
  const qx = Math.max(Math.abs(u) - (1 - r), 0)
  const qy = Math.max(Math.abs(v) - (1 - r), 0)
  if (Math.hypot(qx, qy) > r) return null
  const d = Math.abs(u) + Math.abs(v) // métrica del rombo
  const t = (v + 1) / 2
  if (d <= 0.34) return [...gold(t), 255] // rombo interior
  if (d >= 0.6 && d <= 0.72) return [...gold(t), 255] // marco
  // fondo con un leve halo dorado
  const glow = Math.max(0, 1 - d / 1.1) * 26
  return [14 + glow, 12 + glow * 0.8, 10 + glow * 0.4, 255]
}

for (let y = 0; y < S; y++) {
  for (let x = 0; x < S; x++) {
    let acc = [0, 0, 0, 0]
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const c = sample(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS)
        if (!c) continue
        acc = acc.map((a, i) => a + (i < 3 ? c[i] * c[3] : c[3]))
      }
    }
    const n = SS * SS
    const a = acc[3] / n
    const i = (y * S + x) * 4
    px[i] = a ? acc[0] / acc[3] : 0
    px[i + 1] = a ? acc[1] / acc[3] : 0
    px[i + 2] = a ? acc[2] / acc[3] : 0
    px[i + 3] = a
  }
}

// --- PNG ---
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const c = Buffer.alloc(4)
  c.writeUInt32BE(crc(td))
  return Buffer.concat([len, td, c])
}
const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(S, 0)
ihdr.writeUInt32BE(S, 4)
ihdr[8] = 8 // bits
ihdr[9] = 6 // RGBA
const raw = Buffer.alloc((S * 4 + 1) * S)
for (let y = 0; y < S; y++) px.copy(raw, y * (S * 4 + 1) + 1, y * S * 4, (y + 1) * S * 4)
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0)),
])
mkdirSync('build', { recursive: true })
writeFileSync('build/icon.png', png)
console.log('build/icon.png', png.length, 'bytes')
