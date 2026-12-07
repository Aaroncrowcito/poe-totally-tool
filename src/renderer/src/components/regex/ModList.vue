<script setup lang="ts">
// Lista de mods con buscador. Modo "pick": casilla. Modo "want-avoid": quiero / evitar.
import { computed, ref } from 'vue'
import { Check, X } from 'lucide-vue-next'
import { modKey, type ModEntry } from '../../../../shared/regexGen'
import { locale } from '../../i18n'

const props = defineProps<{
  mods: ModEntry[]
  want: string[]
  avoid?: string[]
  /** Con avoid se muestran los dos botones. */
  title?: string
  lang?: 'en' | 'es'
}>()
const emit = defineEmits<{ 'update:want': [string[]]; 'update:avoid': [string[]] }>()

const q = ref('')
const list = computed(() => {
  const t = q.value.trim().toLowerCase()
  return props.mods.filter((m) => !t || m.lines.join(' ').toLowerCase().includes(t))
})
const toggle = (arr: string[], k: string) => (arr.includes(k) ? arr.filter((x) => x !== k) : [...arr, k])
function setWant(k: string) {
  emit('update:want', toggle(props.want, k))
  if (props.avoid?.includes(k)) emit('update:avoid', props.avoid.filter((x) => x !== k))
}
function setAvoid(k: string) {
  if (!props.avoid) return
  emit('update:avoid', toggle(props.avoid, k))
  if (props.want.includes(k)) emit('update:want', props.want.filter((x) => x !== k))
}
// Textos de la lista en el idioma de la app (los mods, en el del juego).
const en = computed(() => locale.value === 'en')
const pretty = (l: string) => l.replace(/#/g, '#')
</script>

<template>
  <div class="modlist">
    <div class="head">
      <span v-if="title" class="title">{{ title }}</span>
      <input v-model="q" class="search" :placeholder="en ? 'Search mod…' : 'Buscar mod…'" />
    </div>
    <div class="rows">
      <div
        v-for="m in list"
        :key="modKey(m)"
        :class="['mod', { want: want.includes(modKey(m)), avoid: avoid?.includes(modKey(m)) }]"
      >
        <button class="mark w" :title="avoid ? (en ? 'Want' : 'Lo quiero') : (en ? 'Select' : 'Seleccionar')" @click="setWant(modKey(m))"><Check /></button>
        <button v-if="avoid" class="mark a" :title="en ? 'Avoid' : 'Evitar'" @click="setAvoid(modKey(m))"><X /></button>
        <span class="txt" @click="setWant(modKey(m))">
          <span v-for="(l, i) in m.lines" :key="i" class="line">{{ pretty(l) }}</span>
        </span>
      </div>
      <p v-if="!list.length" class="muted small" style="padding: 8px">{{ en ? 'No matching mods.' : 'Ningún mod coincide.' }}</p>
    </div>
  </div>
</template>

<style scoped>
.modlist { border: 1px solid var(--line); border-radius: 10px; background: var(--bg-1); overflow: hidden; }
.head { display: flex; align-items: center; gap: 10px; padding: 8px; border-bottom: 1px solid var(--line); background: var(--bg-2); }
.title { font-family: 'Fontin SmallCaps', var(--font); color: var(--gold); white-space: nowrap; }
.search { flex: 1; }
.rows { max-height: 420px; overflow: auto; padding: 4px; }
.mod { display: flex; align-items: flex-start; gap: 6px; padding: 5px 6px; border-radius: 7px; font-size: 13px; }
.mod:hover { background: var(--bg-3); }
.mark {
  flex: none; width: 22px; height: 22px; border-radius: 6px; display: grid; place-items: center; cursor: pointer;
  border: 1px solid var(--line-2); background: var(--bg-2); color: transparent; padding: 0;
}
.mark svg { width: 14px; height: 14px; stroke-width: 3; }
.mark.w:hover { color: var(--good); }
.mark.a:hover { color: var(--bad); }
.want .mark.w { background: rgba(111, 207, 127, 0.18); border-color: var(--good); color: var(--good); }
.avoid .mark.a { background: rgba(224, 108, 95, 0.18); border-color: var(--bad); color: var(--bad); }
.txt { flex: 1; cursor: pointer; display: flex; flex-direction: column; line-height: 1.35; padding-top: 2px; color: #b8b0f0; }
.want .txt { color: var(--text); }
.avoid .txt { color: var(--bad); text-decoration: line-through; text-decoration-color: rgba(224, 108, 95, 0.5); }
</style>
