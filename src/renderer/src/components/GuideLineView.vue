<script setup lang="ts">
// Una línea de la guía con iconos, colores y pistas con imagen (al pasar el ratón).
import { ref } from 'vue'
import type { GuideLine } from '../../../shared/guide'
import { asset } from '../guideView'

defineProps<{ line: GuideLine; bullets: boolean }>()
const hover = ref<{ file: string; style: Record<string, string> } | null>(null)

function showHint(e: MouseEvent, file: string) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const left = `${Math.max(4, Math.min(r.left, window.innerWidth - 430))}px`
  // Debajo de la palabra en la mitad superior de la pantalla; encima en la inferior.
  const style: Record<string, string> =
    r.top < window.innerHeight / 2
      ? { left, top: `${r.bottom + 8}px` }
      : { left, bottom: `${window.innerHeight - r.top + 8}px` }
  hover.value = { file, style }
}
</script>

<template>
  <div :class="['gl', { hint: line.hint }]">
    <span v-if="bullets && !line.hint" :class="['bullet', { plus: line.optional }]">{{ line.optional ? '+' : '◆' }}</span>
    <span class="body">
      <template v-for="(p, i) in line.parts" :key="i">
        <img v-if="p.type === 'img'" class="ico" :src="asset(`icons/${p.name}.png`)" :alt="p.name" />
        <span
          v-else
          :class="{ hintword: !!p.hint, sp: p.space }"
          :style="{ color: p.color }"
          @mouseenter="p.hint && showHint($event, p.hint)"
          @mouseleave="hover = null"
          >{{ p.text }}</span
        >
      </template>
    </span>
    <Teleport to="body">
      <img
        v-if="hover"
        class="hint-pop"
        :src="asset(`hints/${hover.file}`)"
        :style="hover.style"
      />
    </Teleport>
  </div>
</template>

<style scoped>
.gl { display: flex; align-items: baseline; gap: 7px; line-height: 1.45; letter-spacing: 0.2px; }
.gl.hint { padding-left: 1.35em; font-size: 0.82em; opacity: 0.95; }
.bullet { color: #fff; font-size: 0.7em; width: 0.9em; flex: none; text-align: center; transform: translateY(-0.1em); }
.bullet.plus { color: #3cff3c; font-size: 1em; font-weight: 700; }
.body { flex: 1; }
.sp { margin-left: 0.3em; }
.ico { height: 1.15em; width: auto; vertical-align: -0.22em; margin: 0 0.15em 0 0.3em; }
.hint .ico { height: 1.05em; }
.hintword { text-decoration: underline dotted; text-underline-offset: 3px; cursor: help; }
</style>

<style>
.hint-pop {
  position: fixed; z-index: 1000;
  max-width: 420px; max-height: 320px; border: 1px solid #3a3127; border-radius: 6px;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.7); pointer-events: none; background: #000;
}
</style>
