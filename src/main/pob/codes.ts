// Códigos de Path of Building: base64 (variante URL) de un XML comprimido con zlib.
// También enlaces de webs que guardan códigos (la misma lista que usa PoB-PoE2 en
// Modules/BuildSiteTools.lua): pobb.in, poe.ninja, maxroll, poe2db, pastebin, rentry.
import { deflateSync, inflateSync } from 'node:zlib'
import { tr } from '../../shared/i18n'

export const BUILD_SITES: { label: string; match: RegExp; download: (id: string) => string }[] = [
  { label: 'Maxroll', match: /maxroll\.gg\/poe2\/pob\/([^\s?#]+)/i, download: (id) => `https://maxroll.gg/poe2/api/pob/${id}` },
  { label: 'pobb.in', match: /pobb\.in\/([^\s?#]+)/i, download: (id) => `https://pobb.in/pob/${id}` },
  { label: 'poe.ninja', match: /poe2?\.ninja\/(?:poe2\/)?pob\/([^\s?#]+)/i, download: (id) => `https://poe.ninja/poe2/pob/raw/${id}` },
  { label: 'poe2db', match: /poe2db\.tw\/pob\/([^\s?#/]+)/i, download: (id) => `https://poe2db.tw/pob/${id}/raw` },
  { label: 'Pastebin', match: /pastebin\.com\/(?:raw\/)?(\w+)/i, download: (id) => `https://pastebin.com/raw/${id}` },
  { label: 'PastebinP', match: /pastebinp\.com\/(?:raw\/)?(\w+)/i, download: (id) => `https://pastebinp.com/raw/${id}` },
  { label: 'Rentry', match: /rentry\.co\/(\w+)/i, download: (id) => `https://rentry.co/paste/${id}/raw` },
]

/** Si el texto es un enlace de una web conocida, la URL de donde bajar el código. */
export function siteDownload(input: string): { label: string; url: string } | null {
  const t = input.trim()
  if (!/^https?:\/\//i.test(t) && !/^(www\.)?[\w.-]+\.[a-z]{2,}\//i.test(t)) return null
  for (const s of BUILD_SITES) {
    const m = s.match.exec(t)
    if (m) return { label: s.label, url: s.download(m[1].replace(/\/+$/, '')) }
  }
  return null
}

/** Código de PoB -> XML. Lanza un error legible si no lo es. */
export function decodeBuildCode(code: string): string {
  const clean = code.trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')
  if (!clean || !/^[A-Za-z0-9+/=]+$/.test(clean)) throw new Error(tr('No parece un código de Path of Building.'))
  let xml: string
  try {
    xml = inflateSync(Buffer.from(clean, 'base64')).toString('utf8')
  } catch {
    throw new Error(tr('El código de Path of Building está incompleto o dañado.'))
  }
  if (!/<PathOfBuilding/i.test(xml)) throw new Error(tr('El código no contiene una build de Path of Building.'))
  return xml
}

/** XML -> código de PoB (para copiarlo y abrirlo en PoB). */
export function encodeBuildCode(xml: string): string {
  return deflateSync(Buffer.from(xml, 'utf8')).toString('base64').replace(/\+/g, '-').replace(/\//g, '_')
}

/** Nombre corto de la build a partir del XML (clase, ascendencia y nivel). */
export function describeXml(xml: string): string {
  const b = /<Build\b([^>]*)>/.exec(xml)?.[1] ?? ''
  const at = (k: string) => new RegExp(`\\b${k}="([^"]*)"`).exec(b)?.[1]
  const asc = at('ascendClassName')
  const cls = asc && asc !== 'None' ? asc : at('className')
  const lvl = at('level')
  return [cls, lvl ? tr('nv {lvl}', { lvl }) : ''].filter(Boolean).join(' · ') || 'Build'
}
