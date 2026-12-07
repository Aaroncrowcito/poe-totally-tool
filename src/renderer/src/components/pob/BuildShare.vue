<script setup lang="ts">
// Tarjeta para compartir la build: imagen (copiar o guardar PNG), texto en Markdown para Discord o
// Reddit y el código de PoB.
import { computed, ref } from 'vue'
import { Copy, FileText, ImageDown, X } from 'lucide-vue-next'
import { api } from '../../store'
import { pob, type BuildSlot } from '../../pob/state'
import { classArt } from '../../pob/itemArt'
import { slotLabel } from '../../pob/labels'
import type { PobSummary } from '../../../../shared/pob'
import { tr } from '../../../../shared/i18n'

const props = defineProps<{ slot: BuildSlot; summary: PobSummary }>()
const emit = defineEmits<{ close: [] }>()

const s = computed(() => props.summary)
const raw = computed(() => s.value.raw ?? {})
const n = (k: string) => raw.value[k] ?? 0
const nf = (v: number, d = 0) => v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })
const who = computed(() => (s.value.ascendancy && s.value.ascendancy !== 'None' ? s.value.ascendancy : s.value.className))
const dps = computed(() => n('FullDPS') || n('CombinedDPS') || n('TotalDPS') || n('TotalDot'))
const RES = [
  { k: 'Fire', l: tr('Fuego'), c: '#e0703f' }, { k: 'Cold', l: tr('Hielo'), c: '#5fa8e0' }, { k: 'Lightning', l: tr('Rayo'), c: '#e8d34f' }, { k: 'Chaos', l: tr('Caos'), c: '#b061c9' },
]
const kpis = computed(() =>
  [
    { l: 'DPS', v: dps.value, gold: true },
    { l: tr('Vida'), v: n('Life') },
    { l: tr('Escudo'), v: n('EnergyShield') },
    { l: tr('Maná'), v: n('Mana') },
    { l: 'EHP', v: n('TotalEHP') },
    { l: tr('Espíritu'), v: n('Spirit') },
  ].filter((k) => k.v > 1),
)
const mainGems = computed(() => {
  const g = s.value.skills[(s.value.mainGroup ?? 1) - 1]
  const gems = g ? (Array.isArray(g.gems) ? g.gems : (Object.values(g.gems ?? {}) as typeof g.gems)) : []
  return gems.filter((x) => x.enabled)
})
const keystones = computed(() => s.value.tree.keystones ?? [])
const items = computed(() => s.value.items.filter((i) => !/Flask|Charm/.test(i.slot ?? '')))

// ---------- Markdown ----------
const markdown = computed(() => {
  const L: string[] = []
  L.push(`## ${who.value} · nivel ${s.value.level}${s.value.mainSkill ? ` · ${s.value.mainSkill}` : ''}`)
  L.push('')
  L.push(kpis.value.map((k) => `**${k.l}** ${nf(k.v)}`).join(' · '))
  L.push(`${tr('Resistencias')}: ${RES.map((r) => `${r.l} ${r.k === 'Chaos' && raw.value.ChaosInoculation ? tr('inmune') : nf(n(r.k + 'Resist')) + ' %'}`).join(' / ')}`)
  if (mainGems.value.length) {
    L.push('', `**${tr('Habilidad principal')}**`, mainGems.value.map((g) => `${g.name}${g.support ? '' : ` (${g.level}/${g.quality})`}`).join(' + '))
  }
  if (keystones.value.length) L.push('', `**Piedras angulares:** ${keystones.value.join(', ')}`)
  if (items.value.length) {
    L.push('', `**${tr('Equipo')}**`)
    for (const it of items.value) L.push(`- ${slotLabel(it.slot ?? '')}: ${it.title || it.name}${it.title && it.base ? ` (${it.base})` : ''}`)
  }
  L.push('', tr('_Hecho con PoE Totally Tool · cálculos de Path of Building_'))
  return L.join('\n')
})

// ---------- copiar ----------
const card = ref<HTMLElement | null>(null)
const msg = ref('')
const flash = (t: string) => {
  msg.value = t
  setTimeout(() => (msg.value = ''), 1600)
}
async function image(mode: 'copy' | 'save') {
  const el = card.value
  if (!el) return
  const r = el.getBoundingClientRect()
  const res = await api.pob.captureRect({ x: r.left, y: r.top, width: r.width, height: r.height }, mode, `${who.value} ${s.value.level}`)
  if (typeof res === 'string') {
    const bytes = Uint8Array.from(atob(res), (c) => c.charCodeAt(0))
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([bytes], { type: 'image/png' }) })])
    flash(tr('Imagen copiada'))
  } else if (res) flash(tr('Imagen guardada'))
}
async function copyMd() {
  await navigator.clipboard.writeText(markdown.value)
  flash(tr('Markdown copiado'))
}
async function copyCode() {
  const b = pob[props.slot]
  if (!b) return
  await navigator.clipboard.writeText(await api.pob.encode(b.xml))
  flash(tr('Código copiado'))
}
</script>

<template>
  <div class="back" @click.self="emit('close')">
    <div class="modal">
      <div class="mh">
        <b>{{ $t('Compartir la build') }}</b>
        <span class="grow" />
        <span v-if="msg" class="ok small">{{ msg }}</span>
        <button class="x" :title="$t('Cerrar')" @click="emit('close')"><X /></button>
      </div>

      <div ref="card" class="card-x">
        <div class="ch">
          <img v-if="classArt(s.className, s.ascendancy)" :src="classArt(s.className, s.ascendancy)!" class="pt" alt="" />
          <div>
            <div class="nm">{{ who }}</div>
            <div class="sub">{{ $gn(s.className) }} {{ $t('· nivel') }} {{ s.level }}<template v-if="s.mainSkill"> · {{ $gn(s.mainSkill) }}</template></div>
          </div>
        </div>
        <div class="kp">
          <div v-for="k in kpis" :key="k.l" :class="{ gold: k.gold }"><span>{{ k.l }}</span><b>{{ nf(k.v) }}</b></div>
        </div>
        <div class="rs">
          <div v-for="r in RES" :key="r.k" :style="{ '--c': r.c }"><span>{{ r.l }}</span><b>{{ r.k === 'Chaos' && raw.ChaosInoculation ? $t('Inmune') : nf(n(r.k + 'Resist')) + ' %' }}</b></div>
        </div>
        <div class="cols">
          <div v-if="mainGems.length">
            <h5>{{ $t('Habilidad principal') }}</h5>
            <div v-for="(g, i) in mainGems" :key="i" :class="['gm', { sup: g.support }]">{{ $gn(g.name) }}<span v-if="!g.support"> {{ g.level }}/{{ g.quality }}</span></div>
          </div>
          <div v-if="keystones.length">
            <h5>{{ $t('Piedras angulares') }}</h5>
            <div v-for="k in keystones" :key="k" class="gm">{{ k }}</div>
          </div>
        </div>
        <div v-if="items.length" class="its">
          <h5>{{ $t('Equipo') }}</h5>
          <div class="ig">
            <div v-for="it in items" :key="it.slot" :class="['it', (it.rarity || '').toLowerCase()]">
              <span class="sl">{{ slotLabel(it.slot ?? '') }}</span>{{ $gn(it.title || it.name) }}
            </div>
          </div>
        </div>
        <div class="ft">{{ $t('PoE Totally Tool · cálculos de Path of Building') }}</div>
      </div>

      <div class="acts">
        <button class="btn primary" @click="image('copy')"><Copy />{{ $t('Copiar imagen') }}</button>
        <button class="btn" @click="image('save')"><ImageDown />{{ $t('Guardar PNG') }}</button>
        <button class="btn" @click="copyMd"><FileText />{{ $t('Copiar Markdown') }}</button>
        <button class="btn ghost" @click="copyCode"><Copy />{{ $t('Copiar código de PoB') }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.back { position: fixed; inset: 0; z-index: 50; background: rgba(0, 0, 0, 0.6); display: grid; place-items: center; padding: 20px; }
.modal { width: min(640px, 100%); max-height: 100%; overflow: auto; display: flex; flex-direction: column; gap: 12px; padding: 14px; border-radius: 14px; background: var(--bg-1); border: 1px solid var(--line-2); box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6); }
.mh { display: flex; align-items: center; gap: 10px; }
.mh b { font-family: 'Fontin SmallCaps', var(--font); font-weight: normal; color: var(--gold-2); font-size: 16px; }
.ok { color: var(--good); }
.x { background: transparent; border: 0; color: var(--muted); cursor: pointer; }
.x svg { width: 16px; height: 16px; }
.card-x { display: flex; flex-direction: column; gap: 10px; padding: 16px 18px; border-radius: 12px; border: 1px solid rgba(201, 162, 75, 0.45); background: radial-gradient(120% 90% at 0% 0%, rgba(120, 30, 20, 0.35), transparent 60%), linear-gradient(180deg, #17120d, #0d0a08); }
.ch { display: flex; align-items: center; gap: 12px; }
.pt { width: 56px; height: 56px; border-radius: 50%; object-fit: cover; border: 2px solid rgba(201, 162, 75, 0.6); }
.nm { font-family: var(--display); color: var(--gold-2); font-size: 22px; line-height: 1.1; }
.sub { color: var(--muted); font-family: 'Fontin', var(--font); font-size: 13.5px; }
.kp { display: grid; grid-template-columns: repeat(auto-fit, minmax(90px, 1fr)); gap: 6px; }
.kp > div { display: flex; flex-direction: column; padding: 5px 9px; border-radius: 8px; background: rgba(255, 255, 255, 0.03); border: 1px solid var(--line); }
.kp span { color: var(--muted); font-size: 11.5px; }
.kp b { font-family: var(--display); font-weight: normal; font-size: 17px; }
.kp .gold b { color: var(--gold-2); }
.rs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.rs > div { display: flex; justify-content: space-between; padding: 3px 9px; border-radius: 7px; border-left: 3px solid var(--c); background: rgba(255, 255, 255, 0.03); font-size: 12.5px; }
.rs span { color: var(--muted); }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
h5 { margin: 0 0 3px; font-family: 'Fontin SmallCaps', var(--font); font-weight: normal; color: var(--gold); font-size: 13.5px; }
.gm { font-family: 'Fontin', var(--font); font-size: 13px; }
.gm.sup { padding-left: 12px; color: var(--muted); }
.gm span { color: var(--muted); font-size: 12px; margin-left: 5px; }
.ig { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 14px; }
.it { font-family: 'Fontin', var(--font); font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.it.unique { color: #af6025; }
.it.rare { color: #ffff77; }
.it.magic { color: #8888ff; }
.sl { color: var(--muted); margin-right: 6px; font-size: 11.5px; }
.ft { color: var(--dim); font-size: 11px; text-align: right; }
.acts { display: flex; gap: 8px; flex-wrap: wrap; }
.btn svg { width: 15px; height: 15px; }
</style>
