// Datos de crafteo (mods, tiers y bases del motor de PoB) compartidos por el simulador y el banco
// de la pestaña Build. Se piden una vez.
import { shallowRef } from 'vue'
import { api } from '../store'
import { CraftDb, type CraftData } from '../../../shared/craft'

let raw: Promise<CraftData> | null = null
export const craftDb = shallowRef<CraftDb | null>(null)

export async function loadCraftDb(): Promise<CraftDb> {
  if (craftDb.value) return craftDb.value
  if (!raw) {
    raw = api.pob.craftData()
    raw.catch(() => (raw = null))
  }
  craftDb.value = new CraftDb(await raw, false)
  return craftDb.value
}
