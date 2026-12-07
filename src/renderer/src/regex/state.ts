// Estado de los generadores de regex: se guarda en el navegador para no perderlo al cambiar de pestaña.
import { reactive, watch } from 'vue'
import { locale } from '../i18n'
import en from '../../../shared/data/regex/en.json'
import es from '../../../shared/data/regex/es.json'
import type { RegexData, RegexLang } from '../../../shared/regexGen'
import type { ItemOpts, RelicOpts, TabletOpts, VendorOpts, WaystoneOpts } from '../../../shared/regexBuilders'

export const DATA: Record<RegexLang, RegexData> = { en: en as RegexData, es: es as RegexData }

export type RegexTab = 'vendor' | 'waystone' | 'tablet' | 'relic' | 'item' | 'saved'

export interface RegexState {
  tab: RegexTab
  lang: RegexLang
  autoCopy: boolean
  vendor: VendorOpts
  waystone: WaystoneOpts
  tablet: TabletOpts
  relic: RelicOpts
  item: ItemOpts
}

export const defaults = (): Omit<RegexState, 'tab' | 'lang' | 'autoCopy'> => ({
  vendor: { picked: [], movement: null, ilvlMin: null, ilvlMax: null, clvlMin: null, clvlMax: null, rarity: [], classes: [] },
  waystone: {
    avoid: [], want: [], wantMode: 'any', itemRarity: null, packSize: null, monsterRarity: null, effectiveness: null,
    dropChance: null, tierMin: null, tierMax: null, rarity: [], corrupted: 'any', delirious: null, round: true,
  },
  tablet: { want: [], wantMode: 'any', types: [], rarity: [], minUses: null },
  relic: { prefixes: [], prefixMode: 'any', suffixes: [], suffixMode: 'any' },
  item: { bases: [], rarity: [], similar: false },
})

const KEY = 'poe-companion.regex'
function load(): RegexState {
  // Sin preferencia guardada, las búsquedas salen en el idioma de la app (el del juego suele ser el mismo).
  const base: RegexState = { tab: 'waystone', lang: locale.value === 'es' ? 'es' : 'en', autoCopy: false, ...defaults() }
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    for (const k of Object.keys(base) as (keyof RegexState)[]) {
      if (saved[k] === undefined) continue
      ;(base as any)[k] = typeof base[k] === 'object' ? { ...(base[k] as object), ...saved[k] } : saved[k]
    }
  } catch {
    /* estado dañado: se empieza de cero */
  }
  return base
}

export const rx = reactive(load())
watch(rx, () => localStorage.setItem(KEY, JSON.stringify(rx)), { deep: true })

export function resetTab(tab: RegexTab) {
  if (tab === 'saved') return
  Object.assign(rx[tab], defaults()[tab])
}
