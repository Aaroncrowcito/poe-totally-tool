<script setup lang="ts">
// Panel del speedrun en Leveo: modo de splits, tabla completa contra tu PB y acciones.
import { api, state, updateSettings } from '../store'
import { DEFAULT_TIMER_ANCHOR } from '../../../shared/settings'
import { speedrun, useRunClock } from '../guideView'
import { formatDelta, formatTimer } from '../../../shared/speedrun'
import { formatDuration } from '../../../shared/leveling'
import { SECTION_LABELS } from '../../../shared/guide'
import { tr } from '../../../shared/i18n'

const t = useRunClock()
const sr = speedrun
const deltaClass = (d?: number, gold?: boolean) => (gold ? 'gold' : d === undefined ? '' : d < 0 ? 'ahead' : 'behind')
const newSection = (i: number) => i === 0 || sr.value.rows[i - 1].section !== sr.value.rows[i].section

function clearPb() {
  if (confirm(tr('¿Borrar tu mejor run y los mejores segmentos de este modo?'))) api.speedrun({ clearPb: true })
}
</script>

<template>
  <div class="card src">
    <div class="hd">
      <div class="ttl">
        <b>{{ $t('Speedrun') }}</b>
        <img src="../assets/ui/title-line.webp" alt="" class="orn" />
      </div>
      <div class="clk">
        <span :class="['clock', { idle: !sr.started || sr.paused }]">{{ formatTimer(t) }}</span>
        <span v-if="sr.paused" class="pause-tag">{{ sr.pauseLabel === $t('pausa') ? $t('En pausa') : sr.pauseLabel === $t('menú') ? $t('En pausa · menú') : $t('En pausa · fuera del personaje') }}</span>
      </div>
    </div>

    <div class="row wrap ctl">
      <div class="seg">
        <button :class="{ on: sr.mode === 'zone' }" @click="api.speedrun({ mode: 'zone' })">{{ $t('Zona y jefe') }}</button>
        <button :class="{ on: sr.mode === 'boss' }" @click="api.speedrun({ mode: 'boss' })">{{ $t('Solo jefes') }}</button>
        <button :class="{ on: sr.mode === 'act' }" @click="api.speedrun({ mode: 'act' })">{{ $t('Por acto') }}</button>
      </div>
      <label class="chk" :title="$t('Pulsar Esc en el juego (menú de pausa) para el cronómetro; al seguir jugando vuelve a contar.')">
        <input type="checkbox" :checked="sr.streamer" @change="api.speedrun({ streamer: ($event.target as HTMLInputElement).checked })" /> {{ $t('Modo streamer') }}
      </label>
      <span class="grow"></span>
      <button v-if="!sr.started" class="btn sm" :title="$t('Normalmente empieza solo al entrar en la primera zona')" @click="api.speedrun({ start: true })">{{ $t('Empezar ya') }}</button>
      <button v-else-if="!sr.finished" class="btn sm" @click="api.speedrun({ pause: true })">{{ sr.paused ? $t('Reanudar') : $t('Pausar') }}</button>
      <button v-if="sr.pb" class="btn sm ghost" @click="clearPb">{{ $t('Borrar récord') }}</button>
    </div>
    <div class="row wrap ctl">
      <span class="muted small">{{ $t('En el juego:') }}</span>
      <div class="seg">
        <button :class="{ on: !state.settings!.guideOverlay }" @click="updateSettings({ guideOverlay: false })">{{ $t('Solo cronómetro') }}</button>
        <button :class="{ on: state.settings!.guideOverlay }" @click="updateSettings({ guideOverlay: true })">{{ $t('Cronómetro y guía') }}</button>
      </div>
      <span class="muted small">{{ $t('Tamaño') }}</span>
      <input type="range" min="0.6" max="2" step="0.05" class="size" :value="state.settings!.speedrunTimerScale" @change="updateSettings({ speedrunTimerScale: Number(($event.target as HTMLInputElement).value) })" />
      <button class="btn sm ghost" :title="$t('Encima del cinturón de frascos')" @click="updateSettings({ speedrunTimerAnchor: { ...DEFAULT_TIMER_ANCHOR }, speedrunTimerScale: 1.3 })">{{ $t('Restablecer posición') }}</button>
    </div>
    <p class="muted small">{{ $t('El cronómetro sale encima de los frascos; arrástralo para moverlo. Los splits se ven aquí.') }}</p>
    <p v-if="sr.streamer" class="muted small streamer">
      <b>{{ $t('Modo streamer') }}</b>{{ $t(': al pulsar') }} <span class="kbd">{{ $t('Esc') }}</span> {{ $t('en el juego (abrir el menú) el cronómetro se para para que puedas explicar con calma; vuelve a contar al cerrar el menú, hacer clic o pulsar cualquier tecla. Ojo: si usas') }}
      <span class="kbd">{{ $t('Esc') }}</span> {{ $t('para cerrar el inventario u otra ventana, también se para hasta tu siguiente clic.') }}
    </p>
    <p class="muted small">
      {{ $t('Al salir a la selección de personajes o cerrar el juego, el cronómetro se para solo y sigue al volver a entrar. Cada split se marca solo al entrar en esa zona (en') }} <b>{{ $t('Zona y jefe') }}</b>{{ $t(', con el jefe de ese tramo en naranja); en los otros modos, cuando la guía pasa la página del jefe o del acto. Si alguno no salta, pasa la página con') }} <span class="kbd">›</span> {{ $t('y cuenta como split.') }} <b>{{ $t('Reiniciar') }}</b> {{ $t('empieza un run nuevo y guarda tu récord:') }} <span class="ahead">{{ $t('verde') }}</span> {{ $t('vas por delante de tu mejor run,') }} <span class="behind">{{ $t('rojo') }}</span> {{ $t('por detrás y') }}
      <span class="gold">{{ $t('oro') }}</span> {{ $t('es tu mejor segmento.') }}
    </p>

    <div class="tbl">
      <template v-for="(r, i) in sr.rows" :key="r.key">
        <div v-if="sr.mode !== 'act' && newSection(i)" class="sec">{{ SECTION_LABELS[r.section] ?? $t('Sección {v}', { v: r.section + 1 }) }}</div>
        <div :class="['tr', { cur: r.current, done: r.time !== undefined }]">
          <span class="nm">{{ r.label }}<span v-if="r.boss" class="boss"> · {{ r.boss }}</span></span>
          <span class="seg-t muted">{{ r.segment !== undefined ? formatDuration(r.segment) : '' }}</span>
          <span :class="['d', deltaClass(r.delta, r.gold)]">{{ r.delta !== undefined ? formatDelta(r.delta) : '' }}</span>
          <span class="tm">{{ r.time !== undefined ? formatDuration(r.time) : sr.pb?.splits[r.key] !== undefined ? formatDuration(sr.pb.splits[r.key]) : '—' }}</span>
        </div>
      </template>
    </div>
    <div class="row wrap foot">
      <span>{{ $t('Mejor run') }} <b>{{ sr.pb ? formatDuration(sr.pb.total) : '—' }}</b></span>
      <span v-if="sr.pb" class="muted">{{ new Date(sr.pb.date).toLocaleDateString() }}</span>
      <span>{{ $t('Mejor posible') }} <b>{{ sr.sumOfBest !== undefined ? formatDuration(sr.sumOfBest) : '—' }}</b></span>
      <span v-if="sr.finished" class="gold">{{ $t('¡Run terminado!') }}</span>
    </div>
  </div>
</template>

<style scoped>
.src { margin-top: 12px; display: flex; flex-direction: column; gap: 8px; border-color: rgba(201, 162, 75, 0.35); background: linear-gradient(180deg, rgba(201, 162, 75, 0.06), transparent 120px), var(--bg-1); }
.hd { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.ttl { display: flex; flex-direction: column; gap: 2px; }
.ttl b { font-family: var(--display); color: var(--gold-2); letter-spacing: 1px; font-size: 16px; }
.orn { width: 140px; height: auto; opacity: 0.85; }
.clock {
  font-family: 'Fontin', var(--font); font-weight: 700; font-size: 30px; letter-spacing: 0.5px; font-variant-numeric: tabular-nums;
  background: var(--gold-grad); -webkit-background-clip: text; background-clip: text; color: transparent;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.9));
}
.clock.idle { background: none; color: var(--muted); }
.ctl { gap: 8px; align-items: center; }
.size { width: 120px; accent-color: var(--gold); }
.chk { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; font-size: 13px; margin-left: 6px; }
.chk input { accent-color: var(--gold); margin: 0; }
.clk { display: flex; flex-direction: column; align-items: flex-end; }
.pause-tag { font-size: 11px; letter-spacing: 1px; text-transform: uppercase; color: #8fb3ff; }
.streamer { border-left: 2px solid #8fb3ff; padding-left: 8px; }
.seg { display: inline-flex; gap: 3px; padding: 3px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); }
.seg button { background: transparent; border: 0; color: var(--muted); font: inherit; padding: 3px 12px; border-radius: 7px; cursor: pointer; font-size: 13px; }
.seg button.on { background: var(--bg-4); color: var(--gold-2); box-shadow: inset 0 0 0 1px rgba(201, 162, 75, 0.35); }
.tbl { display: flex; flex-direction: column; max-height: 360px; overflow: auto; border: 1px solid var(--line); border-radius: 8px; padding: 4px; background: rgba(0, 0, 0, 0.25); }
.sec { font-family: var(--display); color: var(--gold); font-size: 12px; letter-spacing: 1px; padding: 6px 6px 2px; border-bottom: 1px solid var(--line); margin-bottom: 2px; }
.tr { display: flex; gap: 10px; align-items: baseline; padding: 3px 6px; border-radius: 5px; font-size: 13.5px; }
.tr.done { color: var(--muted); }
.tr.cur { background: rgba(201, 162, 75, 0.12); box-shadow: inset 3px 0 0 var(--gold); color: var(--text); }
.nm { flex: 1; }
.boss { color: #ff8111; }
.tr.done .boss { color: rgba(255, 129, 17, 0.6); }
.seg-t, .tm, .d { font-family: Consolas, monospace; text-align: right; }
.seg-t { min-width: 4.5em; font-size: 12px; }
.d { min-width: 4.5em; }
.tm { min-width: 5em; }
.ahead { color: #6fcf7f; }
.behind { color: #e06c5f; }
.gold { color: #ffd34d; text-shadow: 0 0 6px rgba(255, 211, 77, 0.4); }
.foot { gap: 16px; font-size: 13px; }
.foot b { font-family: Consolas, monospace; color: var(--gold-2); }
</style>
