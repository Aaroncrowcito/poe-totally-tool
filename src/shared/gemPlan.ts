import { tr } from './i18n'
// Plan de gemas para el leveo: qué gema tallar con cada Uncut Gem según la build importada.
// Los datos salen de Path of Building (bridge.lua -> api.gemPlan): cada gema tiene un tier y solo se puede
// tallar con una Uncut Gem de ese tipo de nivel igual o mayor (Uncut Skill Gem nivel 5 -> gemas de tier ≤ 5).

export type GemKind = 'skill' | 'support' | 'spirit'

export interface PlanGem {
  name: string
  /** Tier de la gema = nivel mínimo de la Uncut Gem. 0 = no se talla (gemas de linaje, de objetos…). */
  tier: number
  level: number
  kind: GemKind
  attr?: 'str' | 'dex' | 'int'
  enabled: boolean
}
export interface PlanGroup { label?: string; enabled: boolean; main: boolean; gems: PlanGem[] }
export interface PlanSet { id: number; title: string; active: boolean; groups: PlanGroup[] | [] }

export const KIND_LABEL: Record<GemKind, { uncut: string; es: string }> = {
  skill: { uncut: 'Uncut Skill Gem', es: tr('Habilidad') },
  support: { uncut: 'Uncut Support Gem', es: tr('Asistencia') },
  spirit: { uncut: 'Uncut Spirit Gem', es: tr('Espíritu') },
}

export interface QueuedGem extends PlanGem {
  /** Skill set del que sale (la primera vez que aparece). */
  set: string
  /** Grupo de enlaces en el que va. */
  group?: string
}

/**
 * Cola de gemas por tipo, en el orden en que se necesitan: skill sets en su orden (las guías los ponen por etapas)
 * y, dentro de cada set, primero el grupo principal y la habilidad antes que sus soportes.
 * @param setIds sets a usar (vacío = todos).
 */
export function gemQueue(sets: PlanSet[], setIds: number[] = []): { queue: QueuedGem[]; notCut: QueuedGem[] } {
  const seen = new Set<string>()
  const queue: QueuedGem[] = []
  const notCut: QueuedGem[] = []
  for (const set of sets) {
    if (setIds.length && !setIds.includes(set.id)) continue
    const groups = [...(set.groups as PlanGroup[])].filter((g) => g.enabled).sort((a, b) => Number(b.main) - Number(a.main))
    for (const g of groups) {
      const gems = [...g.gems].filter((x) => x.enabled).sort((a, b) => Number(a.kind === 'support') - Number(b.kind === 'support'))
      for (const gem of gems) {
        if (seen.has(gem.name)) continue
        seen.add(gem.name)
        const q = { ...gem, set: set.title, group: g.label }
        ;(gem.tier > 0 ? queue : notCut).push(q)
      }
    }
  }
  return { queue, notCut }
}

/**
 * Qué tallar con la próxima Uncut Gem de ese tipo: la primera de la cola que aún no tienes y que se puede tallar
 * con ese nivel (sin nivel: la primera que falte, con el nivel que necesita).
 */
export function nextGem(queue: QueuedGem[], kind: GemKind, taken: Iterable<string>, uncutLevel?: number): QueuedGem | null {
  const have = new Set(taken)
  return queue.find((g) => g.kind === kind && !have.has(g.name) && (uncutLevel == null || g.tier <= uncutLevel)) ?? null
}

/** Las siguientes N de un tipo (para "después vendrán…"). */
export function upcoming(queue: QueuedGem[], kind: GemKind, taken: Iterable<string>, n = 3): QueuedGem[] {
  const have = new Set(taken)
  return queue.filter((g) => g.kind === kind && !have.has(g.name)).slice(0, n)
}

