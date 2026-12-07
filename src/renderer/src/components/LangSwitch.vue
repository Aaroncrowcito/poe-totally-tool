<script setup lang="ts">
// Selector de idioma del menú lateral (encima de Ayuda): enseña la bandera del idioma actual y, al pulsarla,
// despliega hacia la derecha los demás idiomas.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { LOCALES, locale } from '../i18n'
import { updateSettings } from '../store'

type Id = (typeof LOCALES)[number]['id']
const open = ref(false)
const root = ref<HTMLElement | null>(null)
const current = computed(() => LOCALES.find((l) => l.id === locale.value) ?? LOCALES[0])
const others = computed(() => LOCALES.filter((l) => l.id !== locale.value))

function pick(l: Id) {
  open.value = false
  if (l !== locale.value) updateSettings({ locale: l })
}
const onDoc = (e: MouseEvent) => {
  if (open.value && root.value && !root.value.contains(e.target as Node)) open.value = false
}
const onKey = (e: KeyboardEvent) => {
  if (e.key === 'Escape') open.value = false
}
onMounted(() => {
  document.addEventListener('mousedown', onDoc)
  document.addEventListener('keydown', onKey)
})
onUnmounted(() => {
  document.removeEventListener('mousedown', onDoc)
  document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div ref="root" class="lang">
    <button :class="['rail-btn', { on: open }]" :title="$t('Idioma')" :aria-expanded="open" aria-haspopup="true" @click="open = !open">
      <span class="flag"><Flag :id="current.id" /></span>
      <span>{{ current.id.toUpperCase() }}</span>
    </button>
    <div v-if="open" class="menu" role="menu">
      <button v-for="l in others" :key="l.id" class="opt" role="menuitem" @click="pick(l.id)">
        <span class="flag"><Flag :id="l.id" /></span>{{ l.label }}
      </button>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, h } from 'vue'

/** Bandera de cada idioma (SVG propio, sin imágenes externas). */
const Flag = defineComponent({
  props: { id: { type: String, required: true } },
  setup(p) {
    return () =>
      p.id === 'en'
        ? h('svg', { viewBox: '0 0 60 30', 'aria-hidden': 'true' }, [
            h('clipPath', { id: 'uk-s' }, [h('path', { d: 'M0,0 v30 h60 v-30 z' })]),
            h('clipPath', { id: 'uk-t' }, [h('path', { d: 'M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z' })]),
            h('g', { 'clip-path': 'url(#uk-s)' }, [
              h('path', { d: 'M0,0 v30 h60 v-30 z', fill: '#012169' }),
              h('path', { d: 'M0,0 L60,30 M60,0 L0,30', stroke: '#fff', 'stroke-width': 6 }),
              h('path', { d: 'M0,0 L60,30 M60,0 L0,30', 'clip-path': 'url(#uk-t)', stroke: '#C8102E', 'stroke-width': 4 }),
              h('path', { d: 'M30,0 v30 M0,15 h60', stroke: '#fff', 'stroke-width': 10 }),
              h('path', { d: 'M30,0 v30 M0,15 h60', stroke: '#C8102E', 'stroke-width': 6 }),
            ]),
          ])
        : h('svg', { viewBox: '0 0 60 30', 'aria-hidden': 'true' }, [
            h('rect', { width: 60, height: 30, fill: '#AA151B' }),
            h('rect', { y: 7.5, width: 60, height: 15, fill: '#F1BF00' }),
          ])
  },
})
</script>

<style scoped>
.lang { position: relative; display: flex; flex-direction: column; }
.flag { display: grid; place-items: center; height: 20px; }
.flag :deep(svg) { width: 28px; height: 14px; display: block; border-radius: 2px; box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.55); }
.menu {
  position: absolute; left: calc(100% + 10px); top: 50%; transform: translateY(-50%); z-index: 60;
  display: flex; gap: 4px; padding: 5px; border-radius: 10px;
  background: #16120e; border: 1px solid rgba(201, 162, 75, 0.35); box-shadow: 0 6px 20px rgba(0, 0, 0, 0.6);
  animation: slide 0.12s ease-out;
}
@keyframes slide { from { opacity: 0; transform: translate(-6px, -50%); } }
.opt {
  display: flex; align-items: center; gap: 8px; white-space: nowrap; padding: 6px 12px 6px 8px;
  border: 0; border-radius: 7px; background: transparent; color: var(--text); font: inherit; font-size: 13px; cursor: pointer;
}
.opt:hover { background: var(--bg-3); color: var(--gold-2); }
</style>
