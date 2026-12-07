<script setup lang="ts">
// Equipo de una build con la disposición del inventario del juego; al pasar el ratón
// por un objeto aparece su tooltip con los modificadores.
import { computed, ref } from 'vue'
import type { PobItem } from '../../../../shared/pob'
import { itemArt } from '../../pob/itemArt'
import { RARITY_COLOR, slotLabel } from '../../pob/labels'
import ItemTooltip from './ItemTooltip.vue'

const props = defineProps<{ items: PobItem[]; title: string; selected?: string | null }>()
const emit = defineEmits<{ select: [slot: string] }>()

/** Hueco -> posición en la rejilla (columna, fila, ancho, alto en celdas). */
const LAYOUT: Record<string, [number, number, number, number]> = {
  'Weapon 1': [0, 0, 2, 4], Helmet: [3, 0, 2, 2], 'Weapon 2': [6, 0, 2, 4],
  Amulet: [5, 1, 1, 1], 'Ring 1': [2, 2, 1, 1], 'Body Armour': [3, 2, 2, 3], 'Ring 2': [5, 2, 1, 1],
  'Ring 3': [2, 3, 1, 1], Gloves: [0, 4, 2, 2], Belt: [3, 5, 2, 1], Boots: [6, 4, 2, 2],
  'Flask 1': [0, 6, 1, 2], 'Flask 2': [7, 6, 1, 2], 'Charm 1': [2, 6, 1, 1], 'Charm 2': [3, 6, 1, 1], 'Charm 3': [4, 6, 1, 1],
}
const CELL = 46
const SHOWN = ['Weapon 1', 'Helmet', 'Weapon 2', 'Amulet', 'Ring 1', 'Body Armour', 'Ring 2', 'Gloves', 'Belt', 'Boots', 'Flask 1', 'Flask 2', 'Charm 1', 'Charm 2', 'Charm 3']

const slots = computed(() => {
  const by = new Map(props.items.map((i) => [i.slot!, i]))
  const names = [...SHOWN, ...(by.has('Ring 3') ? ['Ring 3'] : [])]
  return names.map((slot) => {
    const [c, r, w, h] = LAYOUT[slot]
    const item = by.get(slot) ?? null
    return { slot, item, art: itemArt(item), style: { left: c * CELL + 'px', top: r * CELL + 'px', width: w * CELL - 4 + 'px', height: h * CELL - 4 + 'px' } }
  })
})

const hover = ref<{ item: PobItem; x: number; y: number } | null>(null)
const move = (item: PobItem | null, e: MouseEvent) => (hover.value = item ? { item, x: e.clientX, y: e.clientY } : null)
</script>

<template>
  <div class="doll-wrap">
    <div class="doll-title">{{ title }}</div>
    <div class="doll" :style="{ width: 8 * CELL + 'px', height: 8 * CELL + 'px' }">
      <div
        v-for="s in slots"
        :key="s.slot"
        :class="['cell', { empty: !s.item, sel: selected === s.slot }]"
        :style="{ ...s.style, '--rc': RARITY_COLOR[s.item?.rarity ?? ''] ?? 'var(--line-2)' }"
        :title="s.item ? '' : slotLabel(s.slot)"
        @mousemove="move(s.item, $event)"
        @mouseleave="hover = null"
        @click="emit('select', s.slot)"
      >
        <img v-if="s.art" :src="s.art" alt="" draggable="false" />
        <span v-else-if="s.item" class="noart">{{ $gn(s.item.title || s.item.base) }}</span>
        <span v-else class="lbl">{{ slotLabel(s.slot) }}</span>
      </div>
    </div>
    <ItemTooltip v-if="hover" :item="hover.item" :x="hover.x" :y="hover.y" />
  </div>
</template>

<style scoped>
.doll-wrap { display: flex; flex-direction: column; align-items: center; gap: 8px; }
.doll-title { font-family: 'Fontin SmallCaps', var(--font); color: var(--gold); font-size: 16px; }
.doll { position: relative; }
.cell {
  position: absolute; display: grid; place-items: center; cursor: pointer; border-radius: 4px;
  background: radial-gradient(circle at 50% 40%, rgba(255, 255, 255, 0.05), rgba(0, 0, 0, 0.35)), #0c0b0a;
  border: 1px solid color-mix(in srgb, var(--rc) 55%, transparent);
  box-shadow: inset 0 0 12px rgba(0, 0, 0, 0.8);
}
.cell:hover { border-color: var(--rc); box-shadow: inset 0 0 14px color-mix(in srgb, var(--rc) 25%, transparent), 0 0 8px color-mix(in srgb, var(--rc) 30%, transparent); }
.cell.sel { outline: 2px solid var(--gold-2); outline-offset: 1px; }
.cell.empty { border-style: dashed; border-color: var(--line); cursor: default; }
.cell img { max-width: 100%; max-height: 100%; object-fit: contain; pointer-events: none; }
.lbl, .noart { font-size: 10.5px; color: var(--muted); text-align: center; padding: 2px; line-height: 1.1; }
.noart { color: var(--rc); }
</style>
