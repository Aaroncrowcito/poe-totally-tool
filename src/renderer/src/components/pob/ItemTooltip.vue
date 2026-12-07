<script setup lang="ts">
// Tooltip de objeto al estilo del juego: nombre, propiedades, requisitos y mods.
import { computed } from 'vue'
import type { PobItem, PobModLine } from '../../../../shared/pob'
import { tr } from '../../../../shared/i18n'

const props = defineProps<{ item: PobItem; x?: number; y?: number; inline?: boolean }>()

const RARITY: Record<string, { color: string; bg: string }> = {
  NORMAL: { color: '#c8c8c8', bg: 'rgba(200,200,200,0.08)' },
  MAGIC: { color: '#8888ff', bg: 'rgba(136,136,255,0.12)' },
  RARE: { color: '#ffff77', bg: 'rgba(255,255,119,0.08)' },
  UNIQUE: { color: '#af6025', bg: 'rgba(175,96,37,0.14)' },
  RELIC: { color: '#60c060', bg: 'rgba(96,192,96,0.12)' },
}
const r = computed(() => RARITY[props.item.rarity] ?? RARITY.NORMAL)
const title = computed(() => props.item.title || props.item.name.split(',')[0])
const showBase = computed(() => props.item.rarity === 'RARE' || props.item.rarity === 'UNIQUE' || props.item.rarity === 'RELIC')

const PROP_ES: Record<string, string> = {
  Quality: tr('Calidad'), 'Block chance': tr('Prob. de bloquear'), Armour: tr('Armadura'), 'Evasion Rating': tr('Evasión'),
  'Energy Shield': tr('Escudo de energía'), Ward: 'Ward', 'Physical Damage': tr('Daño físico'), 'Fire Damage': tr('Daño de fuego'),
  'Cold Damage': tr('Daño de hielo'), 'Lightning Damage': tr('Daño de rayo'), 'Chaos Damage': tr('Daño de caos'),
  'Critical Hit Chance': tr('Prob. de golpe crítico'), 'Attacks per Second': tr('Ataques por segundo'), Spirit: tr('Espíritu'),
}
const groups = computed(() => {
  const by = (k: PobModLine['kind']) => (props.item.mods ?? []).filter((m) => m.kind === k)
  return [by('enchant'), by('rune'), by('implicit'), by('explicit')].filter((g) => g.length)
})
const req = computed(() => {
  const q = props.item.req
  if (!q) return ''
  return [q.level ? `Nivel ${q.level}` : '', q.str ? `${q.str} Fue` : '', q.dex ? `${q.dex} Des` : '', q.int ? `${q.int} Int` : ''].filter(Boolean).join(', ')
})
const modClass = (m: PobModLine) => [m.kind, { crafted: m.crafted, fractured: m.fractured, desecrated: m.desecrated, unsupported: m.unsupported }]

// Que no se salga de la ventana: se coloca a la derecha del ratón o a la izquierda si no cabe.
const style = computed(() => {
  if (props.inline) return { '--rc': r.value.color, '--rbg': r.value.bg }
  const x = props.x ?? 0, y = props.y ?? 0
  const w = 360
  const left = x + 18 + w > window.innerWidth ? x - w - 18 : x + 18
  return { left: Math.max(4, left) + 'px', top: Math.max(4, Math.min(y - 20, window.innerHeight - 80)) + 'px', width: w + 'px', '--rc': r.value.color, '--rbg': r.value.bg }
})
</script>

<template>
  <Teleport to="body" :disabled="inline">
    <div :class="['itip', { inline }]" :style="style">
      <div class="ihead">
        <div class="iname">{{ $gn(title) }}</div>
        <div v-if="showBase" class="iname">{{ $gn(item.base) }}</div>
      </div>
      <div class="ibody">
        <div v-if="item.props?.length" class="sec">
          <div v-for="p in item.props" :key="p.label" class="prop">{{ PROP_ES[p.label] ?? p.label }}: <b>{{ p.value }}</b></div>
        </div>
        <div v-if="req" class="sec req">{{ $t('Requiere: {req}', { req }) }}</div>
        <div v-for="(g, i) in groups" :key="i" class="sec">
          <div v-for="(m, k) in g" :key="k" :class="['mod', ...modClass(m)]" :title="m.unsupported ? $t('Path of Building no calcula este mod') : ''">{{ $gm(m.text) }}</div>
        </div>
        <div v-if="item.corrupted" class="sec corrupted">{{ $t('Corrupto') }}</div>
        <div v-if="!item.mods?.length && !item.props?.length" class="sec muted">{{ $t('Sin modificadores') }}</div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.itip {
  position: fixed; z-index: 1000; pointer-events: none; background: rgba(8, 8, 10, 0.97);
  border: 1px solid var(--rc); box-shadow: 0 8px 30px rgba(0, 0, 0, 0.7); text-align: center; font-size: 14px;
}
.itip.inline { position: static; pointer-events: auto; box-shadow: none; }
.ihead { background: var(--rbg); border-bottom: 1px solid var(--rc); padding: 6px 10px; }
.iname { color: var(--rc); font-family: 'Fontin SmallCaps', var(--font); font-size: 17px; line-height: 1.25; }
.ibody { padding: 2px 12px 6px; }
.sec { padding: 6px 0; }
.sec + .sec { border-top: 1px solid rgba(175, 96, 37, 0.35); }
.prop { color: #7f7f7f; }
.prop b { color: #fff; font-weight: normal; }
.req { color: #7f7f7f; }
.mod { color: #8888ff; line-height: 1.35; }
.mod.enchant, .mod.rune { color: #b4b4ff; }
.mod.implicit { color: #8888ff; }
.mod.crafted { color: #b4b4ff; }
.mod.fractured { color: #a29160; }
.mod.desecrated { color: #b26ad8; }
.mod.unsupported { opacity: 0.55; font-style: italic; }
.corrupted { color: #d20000; }
</style>
