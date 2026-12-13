// Estado compartido del renderer: ajustes y estado de leveo sincronizados con main.

import { computed, reactive, ref } from 'vue'
import { gameInfo } from '../../shared/games'
import type { Poe2Api } from '../../preload'
import type { Settings } from '../../shared/settings'
import type { LevelingState } from '../../shared/leveling'
import type { UpdateStatus } from '../../shared/update'

declare global {
  interface Window {
    poe2: Poe2Api
  }
}

export const api = window.poe2
export const mode = (new URLSearchParams(location.search).get('mode') ?? 'window') as 'overlay' | 'window'

export const state = reactive<{
  settings: Settings | null
  leveling: LevelingState | null
  update: UpdateStatus | null
  logPath: string | null
  gameAttached: boolean
  /** Atajos que tiene otra app y Windows no nos deja usar. */
  busyHotkeys: string[]
}>({ settings: null, leveling: null, update: null, logPath: null, gameAttached: false, busyHotkeys: [] })

/** Juego activo (PoE2 mientras no se haya elegido). */
export const game = computed(() => gameInfo(state.settings?.game))

export const now = ref(Date.now())
setInterval(() => (now.value = Date.now()), 1000)

export async function initStore() {
  state.settings = await api.getSettings()
  state.leveling = state.settings.leveling
  state.logPath = (await api.logStatus()).path
  state.gameAttached = (await api.gameStatus()).attached
  api.onSettingsChanged((s) => {
    state.settings = s
    state.leveling = s.leveling
  })
  api.onLevelingState((l) => (state.leveling = l))
  api.onGameStatus((g) => (state.gameAttached = g.attached))
  state.update = await api.updateStatus()
  api.onUpdateStatus((u) => (state.update = u))
  api.onLogStatus((l) => (state.logPath = l.path))
  state.busyHotkeys = await api.busyHotkeys()
  api.onBusyHotkeys((b) => (state.busyHotkeys = b))
}

export async function updateSettings(patch: Partial<Settings>) {
  // Clonado a JSON plano: los proxies reactivos no se pueden enviar por IPC.
  state.settings = await api.setSettings(JSON.parse(JSON.stringify(patch)))
}

export const uid = () => Math.random().toString(36).slice(2, 10)
