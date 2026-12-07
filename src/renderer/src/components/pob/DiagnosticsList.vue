<script setup lang="ts">
// Lista del diagnóstico de la build: crítico, aviso y consejo, cada uno con su arreglo.
import { computed, ref } from 'vue'
import { AlertTriangle, ChevronDown, Info, OctagonAlert, ShieldCheck } from 'lucide-vue-next'
import type { DiagAction, Diagnostic } from '../../../../shared/buildDiagnostics'

const props = defineProps<{ list: Diagnostic[]; canReco: boolean }>()
const emit = defineEmits<{ action: [a: DiagAction] }>()

const open = ref(true)
const counts = computed(() => ({
  critical: props.list.filter((d) => d.severity === 'critical').length,
  warning: props.list.filter((d) => d.severity === 'warning').length,
  tip: props.list.filter((d) => d.severity === 'tip').length,
}))
const ICON = { critical: OctagonAlert, warning: AlertTriangle, tip: Info }
const actions = (d: Diagnostic) => d.actions.filter((a) => a.kind !== 'reco' || props.canReco)
</script>

<template>
  <section :class="['diag', { ok: !list.length }]">
    <button class="head" @click="open = !open">
      <ShieldCheck v-if="!list.length" class="hico good" />
      <OctagonAlert v-else-if="counts.critical" class="hico crit" />
      <AlertTriangle v-else class="hico warn" />
      <b>{{ $t('Diagnóstico de la build') }}</b>
      <span v-if="!list.length" class="muted small">{{ $t('sin problemas a la vista') }}</span>
      <span v-else class="counts">
        <span v-if="counts.critical" class="cnt critical">{{ $t('{critical} crítico{v}', { critical: counts.critical, v: counts.critical > 1 ? 's' : '' }) }}</span>
        <span v-if="counts.warning" class="cnt warning">{{ $t('{warning} aviso{v}', { warning: counts.warning, v: counts.warning > 1 ? 's' : '' }) }}</span>
        <span v-if="counts.tip" class="cnt tip">{{ $t('{tip} consejo{v}', { tip: counts.tip, v: counts.tip > 1 ? 's' : '' }) }}</span>
      </span>
      <span class="grow" />
      <ChevronDown v-if="list.length" :class="['chev', { up: open }]" />
    </button>
    <div v-if="open && list.length" class="items">
      <div v-for="d in list" :key="d.id" :class="['it', d.severity]">
        <component :is="ICON[d.severity]" class="ico" />
        <div class="txt">
          <div class="t">{{ d.title }}</div>
          <div class="dt">{{ d.detail }}</div>
          <div v-if="actions(d).length" class="acts">
            <button v-for="a in actions(d)" :key="a.label" :class="['btn', 'sm', a.kind === 'reco' ? 'primary' : 'ghost']" @click="emit('action', a)">
              {{ a.label }} →
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.diag { border-radius: 12px; border: 1px solid var(--line); background: var(--bg-2); overflow: hidden; }
.head { display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 14px; background: transparent; border: 0; color: inherit; font: inherit; cursor: pointer; text-align: left; }
.head b { font-family: 'Fontin SmallCaps', var(--font); font-weight: normal; color: var(--gold-2); font-size: 15px; letter-spacing: 0.5px; }
.hico { width: 18px; height: 18px; flex: none; }
.hico.good { color: var(--good); }
.hico.crit { color: var(--bad); }
.hico.warn { color: #e0a84f; }
.counts { display: flex; gap: 6px; flex-wrap: wrap; }
.cnt { font-size: 12px; padding: 1px 8px; border-radius: 999px; border: 1px solid; }
.cnt.critical { color: var(--bad); border-color: rgba(224, 108, 95, 0.45); background: rgba(224, 108, 95, 0.08); }
.cnt.warning { color: #e0a84f; border-color: rgba(224, 168, 79, 0.45); background: rgba(224, 168, 79, 0.08); }
.cnt.tip { color: #8fb6e0; border-color: rgba(143, 182, 224, 0.4); background: rgba(143, 182, 224, 0.07); }
.chev { width: 16px; height: 16px; color: var(--muted); transition: transform 0.15s; }
.chev.up { transform: rotate(180deg); }
.items { display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 8px; padding: 0 12px 12px; }
.it { display: flex; gap: 9px; padding: 8px 10px; border-radius: 10px; border: 1px solid; }
.it.critical { border-color: rgba(224, 108, 95, 0.4); background: linear-gradient(180deg, rgba(224, 108, 95, 0.1), rgba(224, 108, 95, 0.03)); }
.it.warning { border-color: rgba(224, 168, 79, 0.35); background: linear-gradient(180deg, rgba(224, 168, 79, 0.08), rgba(224, 168, 79, 0.02)); }
.it.tip { border-color: rgba(143, 182, 224, 0.3); background: linear-gradient(180deg, rgba(143, 182, 224, 0.07), rgba(143, 182, 224, 0.02)); }
.ico { width: 17px; height: 17px; flex: none; margin-top: 2px; }
.critical .ico { color: var(--bad); }
.warning .ico { color: #e0a84f; }
.tip .ico { color: #8fb6e0; }
.txt { min-width: 0; }
.t { font-weight: 700; font-family: 'Fontin', var(--font); font-size: 14px; }
.dt { color: var(--muted); font-family: 'Fontin', var(--font); font-size: 13px; line-height: 1.35; margin-top: 1px; }
.acts { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
</style>
