// Carpetas de progresión de builds (las versiones de una guía que se van cambiando al subir de nivel).
// El estado vive en el proceso principal; aquí solo se refleja.
import { reactive } from 'vue'
import { api } from './store'
import type { PlanPrompt, PlansState } from '../../shared/buildPlan'

export const plans = reactive<{ state: PlansState | null; prompt: PlanPrompt | null }>({ state: null, prompt: null })

let listening = false
/** Engancha los avisos del proceso principal (una vez) y vuelve a leer el estado (cada vez: si una lectura
 *  falla, la siguiente lo arregla). */
export async function initPlans(): Promise<string> {
  if (!listening) {
    listening = true
    api.onPlansChanged((s) => (plans.state = s))
    api.onPlanPrompt((p) => (plans.prompt = p))
  }
  try {
    plans.state = await api.plans.state()
    plans.prompt = plans.state.prompt
    return ''
  } catch (e) {
    console.warn('plans:state', e)
    return String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  }
}

/** Copia plana para mandar por IPC (los proxies reactivos no se pueden enviar). */
export const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x))
