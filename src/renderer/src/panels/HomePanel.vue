<script setup lang="ts">
// Inicio de la ventana principal: estado y tarjetas de herramientas.
import { computed } from 'vue'
import { ArrowRight } from 'lucide-vue-next'
import { game, state } from '../store'
import { activePanel, menuModules, prettyKey } from '../modules'

const tools = computed(() => menuModules.value.filter((m) => !m.hideOnHome))
</script>

<template>
  <div class="home">
    <section class="hero">
      <div>
        <div class="kicker">{{ $t('{short} · Totally Tool', { short: game.short }) }}</div>
        <h1>{{ game.name }}</h1>
        <span class="flourish"></span>
        <p class="muted">{{ $t('Abre el juego en ventana sin bordes y usa los atajos encima de él. Sin cuenta y sin anuncios.') }}</p>
      </div>
    </section>

    <div v-if="game.id === 'poe1'" class="card wip">
      <b>{{ $t('Work in progress') }}</b>
      <span>{{ $t('El soporte de Path of Exile 1 está en desarrollo: por ahora solo está disponible Regex. El resto de herramientas llegará más adelante.') }}</span>
    </div>

    <div class="status">
      <span class="chip" :title="state.gameAttached ? $t('Path of Exile está abierto') : $t('Abre el juego en ventana sin bordes')">
        <span :class="['dot', { on: state.gameAttached }]"></span>{{ $t('Juego') }} <b>{{ state.gameAttached ? $t('detectado') : $t('cerrado') }}</b>
      </span>
      <span class="chip" :title="state.logPath ?? $t('No se encontró Client.txt')">
        <span :class="['dot', { on: !!state.logPath }]"></span>{{ $t('Client.txt') }} <b>{{ state.logPath ? 'OK' : $t('no encontrado') }}</b>
      </span>
      <span class="chip">
        <span class="dot on gold"></span>{{ $t('Liga') }} <b>{{ state.settings?.league || $t('automática') }}</b>
      </span>
      <span class="chip link" :title="$t('Abrir el price check para pegar un objeto copiado')" @click="activePanel = 'price'">
        {{ $t('Precio de objeto') }} <span class="kbd">{{ prettyKey(state.settings?.hotkeys.priceCheck) }}</span>
      </span>
      <span class="chip" :title="$t('Mostrar u ocultar el overlay')">
        {{ $t('Mostrar / ocultar overlay') }} <span class="kbd">{{ prettyKey(state.settings?.hotkeys.toggleOverlay) }}</span>
      </span>
    </div>

    <h3>{{ $t('Herramientas') }}</h3>
    <div class="tiles">
      <button v-for="m in tools" :key="m.id" class="tile" @click="activePanel = m.id">
        <span class="ico"><component :is="m.icon" /></span>
        <span class="txt">
          <span class="name">{{ m.label }}</span>
          <span class="desc">{{ m.desc }}</span>
        </span>
        <span class="foot">
          <span v-if="m.hotkey && state.settings?.hotkeys[m.hotkey]" class="kbd">{{ prettyKey(state.settings?.hotkeys[m.hotkey]) }}</span>
          <span class="grow"></span>
          <ArrowRight class="go" />
        </span>
      </button>
    </div>
    <p v-if="!game.features.leveling" class="muted small" style="margin-top: 14px">
      {{ $t('La guía de leveo y los layouts de {short} llegarán más adelante.', { short: game.short }) }}
    </p>
  </div>
</template>

<style scoped>
.wip { display: flex; flex-direction: column; gap: 2px; margin: 12px 0 4px; border-left: 3px solid #e0a040; }
.wip b { color: #f0c060; font-family: var(--display); font-weight: normal; letter-spacing: 0.5px; }
.wip span { color: var(--muted); }
.hero {
  position: relative; padding: 26px 28px; border-radius: 16px; margin-bottom: 18px; overflow: hidden;
  border: 1px solid var(--line-2);
  background: var(--hero-bg);
}
.hero::after {
  content: ''; position: absolute; right: -40px; top: -40px; width: 220px; height: 220px; transform: rotate(45deg);
  border: 1px solid rgba(232, 200, 115, 0.18); box-shadow: inset 0 0 0 22px rgba(232, 200, 115, 0.03);
}
.kicker { color: var(--gold); font-family: 'Fontin SmallCaps', var(--font); font-size: 14px; letter-spacing: 1.2px; margin-bottom: 4px; }
.hero h1 { font-size: 30px; }
.hero p { margin: 6px 0 0; max-width: 620px; font-family: 'Fontin', sans-serif; font-size: 15px; }

.status { display: flex; flex-wrap: wrap; gap: 8px; }
.chip {
  display: inline-flex; align-items: center; gap: 7px; padding: 6px 12px; border-radius: 999px;
  background: var(--bg-2); border: 1px solid var(--line); color: var(--muted); font-size: 13.5px; white-space: nowrap;
}
.chip b { color: var(--text); font-weight: 600; }
.chip.link { cursor: pointer; }
.chip.link:hover { border-color: var(--line-2); background: var(--bg-3); color: var(--text); }
.dot { width: 9px; height: 9px; border-radius: 50%; background: var(--dim); flex: none; }
.dot.on { background: var(--good); box-shadow: 0 0 10px rgba(111, 207, 127, 0.6); }
.dot.gold { background: var(--gold); box-shadow: 0 0 10px rgba(201, 162, 75, 0.5); }

.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px; }
.tile {
  display: flex; flex-direction: column; gap: 12px; text-align: left; cursor: pointer; font: inherit; color: inherit;
  padding: 16px; border-radius: 14px; border: 1px solid var(--line);
  background: var(--tile-bg);
  transition: transform 0.15s, border-color 0.15s, box-shadow 0.15s;
}
.tile:hover { background: var(--tile-bg-hover); transform: translateY(-2px); border-color: rgba(201, 162, 75, 0.6); box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45), 0 0 24px rgba(201, 162, 75, 0.08); }
.ico {
  width: 54px; height: 54px; border-radius: 10px; display: grid; place-items: center; color: var(--gold-2);
  background: radial-gradient(circle at 30% 25%, rgba(232, 200, 115, 0.22), rgba(232, 200, 115, 0.04));
  border: 1px solid rgba(201, 162, 75, 0.35);
}
.ico :deep(svg) { width: 22px; height: 22px; stroke-width: 1.6; }
.txt { display: flex; flex-direction: column; gap: 4px; }
.name { font-family: var(--display); font-weight: 700; font-size: 15.5px; letter-spacing: 0.5px; color: var(--text); }
.desc { color: var(--muted); font-family: 'Fontin', sans-serif; font-size: 14px; line-height: 1.4; }
.foot { display: flex; align-items: center; margin-top: auto; }
.go { width: 16px; height: 16px; color: var(--dim); transition: color 0.15s, transform 0.15s; }
.tile:hover .go { color: var(--gold-2); transform: translateX(3px); }
</style>
