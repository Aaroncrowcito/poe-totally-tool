// Imagen de cada objeto: arte del juego (scripts/gen-item-art.mjs) en public/items/.
import art from '../../../shared/data/itemArt.json'
import type { PobItem } from '../../../shared/pob'

const ART = art as { bases: Record<string, string>; uniques: Record<string, string> }

/** URL de la imagen del objeto (los únicos tienen arte propio). null si no hay. */
export function itemArt(item: Pick<PobItem, 'title' | 'base' | 'rarity'> | null | undefined): string | null {
  if (!item) return null
  const file = (item.rarity === 'UNIQUE' || item.rarity === 'RELIC') && item.title ? ART.uniques[item.title] ?? ART.bases[item.base] : ART.bases[item.base]
  return file ? `./items/${file}` : null
}

import classArtMap from '../../../shared/data/classArt.json'
const CLASS_ART = classArtMap as Record<string, string>

/** Ilustración de la ascendencia (o de la clase si no tiene), sacada del juego. */
export function classArt(className?: string | null, ascendancy?: string | null): string | null {
  const file = (ascendancy && ascendancy !== 'None' && CLASS_ART[ascendancy]) || (className && CLASS_ART[className])
  return file ? `./classes/${file}` : null
}
