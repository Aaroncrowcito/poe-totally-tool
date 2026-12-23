<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { game, state, updateSettings } from '../store'
import { getLeagues } from '../tradeData'
import { DEFAULT_CHAT_COMMANDS, DEFAULT_GUIDE_ANCHOR, FONTS, type ChatCommand, type FontId, type Settings } from '../../../shared/settings'
import { NO_THEME, themeFor, themesFor } from '../../../shared/themes'
import { computed } from 'vue'
import { tr } from '../../../shared/i18n'
import UpdateCheck from '../components/UpdateCheck.vue'

const themes = computed(() => themesFor(game.value.id))
const currentTheme = computed(() => themeFor(game.value.id, state.settings?.themes?.[game.value.id])?.id ?? NO_THEME)
const setTheme = (id: string) => updateSettings({ themes: { ...state.settings!.themes, [game.value.id]: id } })

const s = state.settings!
const leagues = ref<{ id: string; text: string }[]>([])
const leagueError = ref<string | null>(null)
const logPath = ref(s.clientLogPath)

onMounted(async () => {
  try {
    leagues.value = await getLeagues()
  } catch (e: any) {
    leagueError.value = tr('No se pudo cargar la lista de ligas (¿sin conexión?).')
  }
})

const hotkeyLabels: Record<keyof Settings['hotkeys'], string> = {
  toggleOverlay: tr('Mostrar / ocultar overlay'),
  home: tr('Inicio (todas las herramientas)'),
  priceCheck: tr('Price check (objeto bajo el cursor)'),
  leveling: tr('Guía de leveo (panel completo)'),
  layouts: tr('Layouts de la zona actual'),
  guidePrev: tr('Guía: página anterior'),
  guideNext: tr('Guía: página siguiente'),
  regex: 'Regex',
  pob: 'Path of Building',
  pobCompare: tr('Comparar objeto con mi build (bajo el cursor)'),
  rewardPrices: tr('Precios de la lista de recompensas (Expedición)'),
}

/**
 * Convierte una pulsación en un acelerador de Electron ("CommandOrControl+Shift+D").
 * "" = quitar el atajo (Retroceso/Supr); null = solo se pulsó un modificador.
 */
function acceleratorFrom(e: KeyboardEvent): string | null {
  e.preventDefault()
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null
  if (e.key === 'Backspace' || e.key === 'Delete') return ''
  const parts: string[] = []
  if (e.ctrlKey) parts.push('CommandOrControl')
  if (e.altKey) parts.push('Alt')
  if (e.shiftKey) parts.push('Shift')
  let k = e.code.startsWith('Key') ? e.code.slice(3) : e.code.startsWith('Digit') ? e.code.slice(5) : e.key
  if (k === ' ') k = 'Space'
  if (k.length === 1) k = k.toUpperCase()
  parts.push(k)
  ;(e.target as HTMLInputElement).blur()
  return parts.join('+')
}

function captureHotkey(key: keyof Settings['hotkeys'], e: KeyboardEvent) {
  const accel = acceleratorFrom(e)
  if (accel !== null) updateSettings({ hotkeys: { ...state.settings!.hotkeys, [key]: accel } })
}

// ---------- Comandos de chat (F5 → /hideout...) ----------
const chatCommands = computed(() => state.settings!.chatCommands ?? [])
const saveCommands = (list: ChatCommand[]) => updateSettings({ chatCommands: list })
const patchCommand = (id: string, patch: Partial<ChatCommand>) =>
  saveCommands(chatCommands.value.map((c) => (c.id === id ? { ...c, ...patch } : c)))
function captureCommandKey(id: string, e: KeyboardEvent) {
  const accel = acceleratorFrom(e)
  if (accel !== null) patchCommand(id, { hotkey: accel })
}
const addCommand = () => saveCommands([...chatCommands.value, { id: `cmd-${Date.now()}`, label: '', command: '/', hotkey: '' }])
const removeCommand = (id: string) => saveCommands(chatCommands.value.filter((c) => c.id !== id))
/** Los de serie que se hayan borrado, para poder volver a añadirlos. */
const missingDefaults = computed(() => DEFAULT_CHAT_COMMANDS.filter((d) => !chatCommands.value.some((c) => c.id === d.id)))
const restoreDefault = (d: ChatCommand) => saveCommands([...chatCommands.value, { ...d, hotkey: '' }])
/** Un atajo repetido entre los de la app y los comandos: solo funcionaría uno. */
function duplicated(accel: string, self: string): boolean {
  if (!accel) return false
  const s = state.settings!
  const others = [...Object.values(s.hotkeys), ...chatCommands.value.filter((c) => c.id !== self).map((c) => c.hotkey), ...s.regexPresets.map((p) => p.hotkey ?? '')]
  return others.includes(accel)
}

const pretty = (a: string) => a.replace('CommandOrControl', 'Ctrl')

</script>

<template>
  <div>
    <h2>{{ $t('Ajustes') }}</h2>

    <h3>{{ $t('Liga') }}</h3>
    <select :value="state.settings!.league" @change="updateSettings({ league: ($event.target as HTMLSelectElement).value })">
      <option value="">{{ $t('Automática (liga de desafío actual)') }}</option>
      <option v-if="state.settings!.league && !leagues.some((l) => l.id === state.settings!.league)" :value="state.settings!.league">
        {{ state.settings!.league }}
      </option>
      <option v-for="l in leagues" :key="l.id" :value="l.id">{{ l.text }}</option>
    </select>
    <p v-if="leagueError" class="muted small">{{ leagueError }}</p>

    <h3>{{ $t('Apariencia') }}</h3>
    <p class="muted small">{{ $t('Fondo para {name}. Cada juego recuerda el suyo.', { name: game.name }) }}</p>
    <div class="themes">
      <button
        v-for="t in themes"
        :key="t.id"
        :class="['theme', { on: currentTheme === t.id }]"
        :style="{ backgroundImage: `url('themes/${t.file}')`, backgroundPosition: t.position ?? '50% 50%' }"
        @click="setTheme(t.id)"
      >
        <span>{{ t.name }}</span>
      </button>
      <button :class="['theme', 'plain', { on: currentTheme === NO_THEME }]" @click="setTheme(NO_THEME)"><span>{{ $t('Sin fondo') }}</span></button>
    </div>
    <label class="row small" style="gap: 8px; margin-top: 12px">
      <span style="width: 120px">{{ $t('Oscurecer fondo') }}</span>
      <input type="range" min="0.15" max="0.9" step="0.05" style="width: 220px" :value="state.settings!.bgDim" @input="updateSettings({ bgDim: Number(($event.target as HTMLInputElement).value) })" />
      <span class="muted">{{ Math.round(state.settings!.bgDim * 100) }}%</span>
    </label>
    <label class="row small" style="gap: 8px; margin-top: 8px">
      <span style="width: 120px">{{ $t('Fuente') }}</span>
      <select style="width: 320px" :value="state.settings!.font" @change="updateSettings({ font: ($event.target as HTMLSelectElement).value as FontId })">
        <option v-for="(f, id) in FONTS" :key="id" :value="id">{{ f.label }}</option>
      </select>
    </label>

    <h3>{{ $t('Atajos de teclado') }}</h3>
    <p class="muted small">{{ $t('Haz clic en un atajo y pulsa la combinación nueva. Retroceso para quitarlo. Solo funcionan con el juego en primer plano.') }}</p>
    <div v-for="(label, key) in hotkeyLabels" :key="key" class="row hk">
      <span class="grow">{{ label }}</span>
      <input
        class="kbd-input"
        readonly
        :value="pretty(state.settings!.hotkeys[key])"
        placeholder="—"
        @keydown="captureHotkey(key, $event)"
      />
      <span v-if="state.settings!.hotkeys[key] && state.busyHotkeys.includes(state.settings!.hotkeys[key])" class="busy">
        {{ $t('Ocupado por otra app: elige otra tecla') }}
      </span>
    </div>

    <h3>{{ $t('Comandos de chat') }}</h3>
    <p class="muted small">{{ $t('Con el juego delante, el atajo escribe el comando en el chat y lo envía, como si lo escribieras tú (por ejemplo F5 para ir al hideout). Un comando por pulsación.') }}</p>
    <div v-for="c in chatCommands" :key="c.id" class="row hk cmd">
      <input class="cmd-label" :value="$t(c.label)" :placeholder="$t('Nombre')" @change="patchCommand(c.id, { label: ($event.target as HTMLInputElement).value })" />
      <input class="cmd-text" :value="c.command" placeholder="/hideout" spellcheck="false" @change="patchCommand(c.id, { command: ($event.target as HTMLInputElement).value })" />
      <input class="kbd-input" readonly :value="pretty(c.hotkey)" placeholder="—" @keydown="captureCommandKey(c.id, $event)" />
      <button class="btn sm ghost" :title="$t('Quitar')" @click="removeCommand(c.id)">✕</button>
      <span v-if="c.hotkey && state.busyHotkeys.includes(c.hotkey)" class="busy">{{ $t('Ocupado por otra app: elige otra tecla') }}</span>
      <span v-else-if="duplicated(c.hotkey, c.id)" class="busy">{{ $t('Esta tecla ya la usa otro atajo de la app') }}</span>
    </div>
    <div class="row" style="gap: 8px; margin-top: 8px">
      <button class="btn sm" @click="addCommand">{{ $t('+ Añadir comando') }}</button>
      <button v-for="d in missingDefaults" :key="d.id" class="btn sm ghost" @click="restoreDefault(d)">+ {{ $t(d.label) }}</button>
    </div>

    <h3>{{ $t('Precios de recompensas en pantalla') }}</h3>
    <p class="muted small">
      {{ $t('En la lista de recompensas de Expedición (Runeshape Combinations), pulsa {key} y saldrá el precio de poe.ninja al lado de cada fila. La app lee la pantalla con el OCR de Windows: no toca el juego.', { key: pretty(state.settings!.hotkeys.rewardPrices) || '—' }) }}
    </p>
    <label class="row">
      <input type="checkbox" :checked="state.settings!.rewardPricesAuto" @change="updateSettings({ rewardPricesAuto: ($event.target as HTMLInputElement).checked })" />
      {{ $t('Automático: mostrar los precios siempre que salga la lista (lee la pantalla cada segundo y gasta algo más de CPU)') }}
    </label>
    <label class="row">
      {{ $t('Moneda de los precios') }}
      <select :value="state.settings!.rewardCurrency" @change="updateSettings({ rewardCurrency: ($event.target as HTMLSelectElement).value as 'chaos' | 'exalted' })">
        <option value="chaos">{{ $t('Orbes de caos') }}</option>
        <option value="exalted">{{ $t('Orbes exaltados') }}</option>
      </select>
      <span class="muted small">{{ $t('Si vale más de una divina, sale en divinas.') }}</span>
    </label>

    <h3>{{ $t('Client.txt (guía de leveo)') }}</h3>
    <p class="small">
      <span v-if="state.logPath" class="ok">{{ $t('✓ Leyendo {logPath}', { logPath: state.logPath }) }}</span>
      <span v-else class="muted">{{ $t('No encontrado automáticamente.') }}</span>
    </p>
    <div class="row">
      <input v-model="logPath" class="grow" :placeholder="`…\\${game.installDirs[0]}\\logs\\Client.txt`" />
      <button class="btn" @click="updateSettings({ clientLogPath: logPath })">{{ $t('Guardar') }}</button>
    </div>
    <template v-if="game.features.leveling">
    <h3>{{ $t('Caja de la guía') }}</h3>
    <label class="row small" style="gap: 6px">
      <input type="checkbox" :checked="state.settings!.guideOverlay" @change="updateSettings({ guideOverlay: ($event.target as HTMLInputElement).checked })" />
      {{ $t('Mostrar la caja de la guía encima del juego (arrástrala por la cabecera para moverla)') }}
    </label>
    <label class="row small" style="gap: 8px; margin-top: 8px">
      <span>{{ $t('Tamaño') }}</span>
      <input type="range" min="0.7" max="1.6" step="0.05" style="width: 200px" :value="state.settings!.guideBoxScale" @change="updateSettings({ guideBoxScale: Number(($event.target as HTMLInputElement).value) })" />
      <span class="muted">{{ Math.round(state.settings!.guideBoxScale * 100) }}%</span>
      <button class="btn sm ghost" @click="updateSettings({ guideBoxAnchor: { ...DEFAULT_GUIDE_ANCHOR }, guideBoxScale: 1 })">{{ $t('Restablecer posición') }}</button>
    </label>
    </template>

    <h3>{{ $t('Avanzado') }}</h3>
    <label class="field">
      <span>{{ $t('Título de la ventana del juego (reinicia la app al cambiarlo)') }}</span>
      <input :value="state.settings!.windowTitle" @change="updateSettings({ windowTitle: ($event.target as HTMLInputElement).value })" />
    </label>

    <h3>{{ $t('Acerca de') }}</h3>
    <div v-if="state.update?.current" class="row about">
      <span class="small">{{ $t('Versión {version}', { version: state.update.current }) }}{{ state.update.portable ? ' · ' + $t('portable') : '' }}</span>
      <UpdateCheck />
    </div>
    <p class="muted small">
      {{ $t('PoE Totally Tool es un proyecto libre y open source. No está afiliado ni respaldado por Grinding Gear Games. No lee la memoria del juego ni automatiza acciones: solo usa el texto que el juego copia al portapapeles, el archivo Client.txt y la API pública de trade.') }}
    </p>
  </div>
</template>

<style scoped>
.busy { color: #e07a5f; font-size: 12.5px; flex-basis: 100%; text-align: right; }
.about { display: flex; align-items: center; gap: 12px; margin: 6px 0 10px; }
.themes { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; }
.theme {
  position: relative; aspect-ratio: 16 / 9; border-radius: 10px; border: 2px solid var(--line-2); cursor: pointer;
  background-size: cover; background-color: #0b0a09; overflow: hidden; padding: 0; font: inherit;
  transition: border-color 0.15s, transform 0.15s;
}
.theme:hover { border-color: var(--gold); transform: translateY(-1px); }
.theme.on { border-color: var(--gold-2); box-shadow: 0 0 0 1px var(--gold-2), 0 0 18px rgba(232, 200, 115, 0.25); }
.theme span {
  position: absolute; left: 0; right: 0; bottom: 0; padding: 14px 8px 5px; text-align: left; font-size: 12.5px; color: #f2ede6;
  background: linear-gradient(180deg, transparent, rgba(0, 0, 0, 0.85));
}
.theme.plain { background: repeating-linear-gradient(135deg, #14110e 0 8px, #0f0d0b 8px 16px); }
.theme.plain span { background: none; text-align: center; top: 50%; bottom: auto; transform: translateY(-50%); padding: 0; color: var(--muted); }
.hk { padding: 4px 0; border-bottom: 1px solid var(--line); flex-wrap: wrap; }
.kbd-input { width: 200px; text-align: center; font-family: Consolas, monospace; cursor: pointer; }
.cmd { gap: 8px; }
.cmd-label { flex: 1; min-width: 140px; }
.cmd-text { width: 180px; font-family: Consolas, monospace; }
.kbd-input:focus { border-color: var(--gold); background: var(--bg-3); }
</style>
