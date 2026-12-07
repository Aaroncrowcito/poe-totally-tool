<script setup lang="ts">
// Lista de cambios de stats (antes -> después) como el tooltip de comparar de PoB.
import { computed } from 'vue'
import { statLabel } from '../../pob/labels'
import { formatPob, type PobChange } from '../../../../shared/pob'

const props = defineProps<{ changes: PobChange[]; limit?: number }>()
const shown = computed(() => (props.limit ? props.changes.slice(0, props.limit) : props.changes))
const pct = (c: PobChange) => (c.before !== 0 && c.after !== 0 && !c.fmt.includes('%') ? (c.after / c.before - 1) * 100 : null)
</script>

<template>
  <div class="changes">
    <p v-if="!changes.length" class="muted small">{{ $t('No cambia nada que PoB muestre.') }}</p>
    <div v-for="c in shown" :key="c.stat" :class="['ch', c.better ? 'up' : 'down']">
      <span class="lbl">{{ statLabel(c.label) }}</span>
      <span class="vals muted small">{{ formatPob(c.before, c.fmt, c.pc) }} → {{ formatPob(c.after, c.fmt, c.pc) }}</span>
      <b class="diff">
        {{ formatPob(c.diff, c.fmt, c.pc, true) }}
        <span v-if="pct(c) !== null" class="small">({{ pct(c)! > 0 ? '+' : '' }}{{ pct(c)!.toFixed(1) }}%)</span>
      </b>
    </div>
  </div>
</template>

<style scoped>
.changes { display: flex; flex-direction: column; gap: 2px; }
.ch { display: grid; grid-template-columns: 1fr auto 130px; gap: 10px; align-items: baseline; padding: 3px 6px; border-radius: 6px; }
.ch:hover { background: var(--bg-3); }
.diff { text-align: right; white-space: nowrap; }
.up .diff { color: var(--good); }
.down .diff { color: var(--bad); }
.vals { white-space: nowrap; }
</style>
