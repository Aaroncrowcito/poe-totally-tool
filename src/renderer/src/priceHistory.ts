// Últimos price checks. Se guardan solo en este ordenador (localStorage).
import { ref } from 'vue'

export interface PastCheck {
  text: string
  name: string
  rarity: string
  /** Precio sugerido en exaltadas, si lo hubo. */
  ex?: number
  at: number
  league: string
}
const KEY = 'price.history'
const MAX = 30

function read(): PastCheck[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
export const history = ref<PastCheck[]>(read())

export function remember(c: PastCheck) {
  // Se relee: la ventana y el overlay comparten la lista.
  history.value = [c, ...read().filter((x) => x.text !== c.text)].slice(0, MAX)
  localStorage.setItem(KEY, JSON.stringify(history.value))
}
export function refreshHistory() {
  history.value = read()
}
export function clearHistory() {
  history.value = []
  localStorage.removeItem(KEY)
}
