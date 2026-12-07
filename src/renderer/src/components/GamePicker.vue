<script setup lang="ts">
// Pantalla de elección de juego: dos portadas, PoE1 y PoE2.
// Por defecto las portadas son dibujos propios; el usuario puede poner su propia imagen
// (p. ej. el logo oficial), que se guarda solo en su equipo.
import { ref, watch } from 'vue'
import { ImagePlus, Trash2 } from 'lucide-vue-next'
import { api, state } from '../store'
import { GAMES, type GameId } from '../../../shared/games'
import { tr } from '../../../shared/i18n'

defineProps<{ embedded?: boolean }>()
const emit = defineEmits<{ picked: [] }>()

const cards: { id: GameId; tagline: string; tools: string; wip?: boolean }[] = [
  { id: 'poe1', tagline: tr('Por ahora solo Regex'), tools: tr('El resto de herramientas, más adelante'), wip: true },
  { id: 'poe2', tagline: tr('Todas las herramientas'), tools: tr('Precios, leveo, layouts, regex…') },
]
const busy = ref<GameId | null>(null)

const covers = ref<Partial<Record<GameId, string>>>({})
/** Imágenes verticales (carátulas) llenan la portada; logos y apaisadas se encajan. */
const fill = ref<Partial<Record<GameId, boolean>>>({})
watch(
  () => JSON.stringify(state.settings?.covers ?? {}),
  async () => (covers.value = await api.covers()),
  { immediate: true },
)
function onImg(id: GameId, e: Event) {
  const img = e.target as HTMLImageElement
  fill.value = { ...fill.value, [id]: img.naturalHeight / img.naturalWidth > 1.1 }
}

async function pick(id: GameId) {
  if (busy.value) return
  busy.value = id
  await api.selectGame(id) // si cambia la ventana del juego, la app se reinicia sola
  busy.value = null
  emit('picked')
}
</script>

<template>
  <div :class="['picker', { embedded }]">
    <header>
      <img class="mark" src="../assets/ui/logo-mark.svg" alt="" />
      <div>
        <h1>{{ $t('Biblioteca') }}</h1>
        <span class="flourish"></span>
        <p class="muted">{{ $t('Elige el juego. Puedes cambiarlo cuando quieras desde la barra superior.') }}</p>
      </div>
    </header>

    <div class="covers">
      <button
        v-for="c in cards"
        :key="c.id"
        :class="['cover-card', c.id, { current: state.settings?.game === c.id, busy: busy === c.id }]"
        @click="pick(c.id)"
      >
        <div class="cover">
          <span class="plat">{{ GAMES[c.id].short }}</span>
          <span v-if="state.settings?.game === c.id" class="using">{{ $t('En uso') }}</span>
          <span v-if="c.wip" class="wip">{{ $t('Work in progress') }}</span>
          <span class="cover-tools" @click.stop>
            <span class="tool" :title="$t('Cambiar la imagen de la portada')" @click="api.pickCover(c.id)"><ImagePlus /></span>
            <span v-if="covers[c.id]" class="tool" :title="$t('Quitar la imagen')" @click="api.resetCover(c.id)"><Trash2 /></span>
          </span>
          <img
            v-if="covers[c.id]"
            :class="['custom', { fill: fill[c.id] }]"
            :src="covers[c.id]"
            alt=""
            @load="onImg(c.id, $event)"
          />
          <!-- Portada por defecto: arte oficial con el logo del juego -->
          <img v-else class="official" :src="`covers/${c.id}.jpg`" :alt="GAMES[c.id].name" />
        </div>
        <div class="meta">
          <div class="name">{{ GAMES[c.id].name }}</div>
          <div class="sub"><span class="dot"></span>{{ c.tagline }}</div>
          <div class="sub dim">{{ c.tools }}</div>
        </div>
      </button>
    </div>
  </div>
</template>

<style scoped>
.wip { position: absolute; left: 10px; bottom: 10px; z-index: 2; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; letter-spacing: 0.4px; color: #1d1606; background: linear-gradient(180deg, #f0c060, #d08a2a); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.6); }
.picker { height: 100%; overflow: auto; padding: 56px; display: flex; flex-direction: column; align-items: center; }
.picker.embedded { height: auto; padding: 0; overflow: visible; }
header { display: flex; align-items: center; gap: 16px; margin-bottom: 34px; }
header .mark { width: 40px; height: 40px; color: var(--gold-2); filter: drop-shadow(0 0 12px rgba(232, 200, 115, 0.35)); }
header h1 { font-size: 34px; margin: 0; }
header p { margin: 2px 0 0; }

.covers { display: flex; gap: 34px; flex-wrap: wrap; }
.cover-card {
  width: 270px; padding: 0; background: none; border: 0; cursor: pointer; text-align: left; color: inherit; font: inherit;
}
.cover {
  position: relative; aspect-ratio: 3 / 4; border-radius: 16px; overflow: hidden;
  border: 2px solid #2f2922; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55);
  transition: transform 0.2s, border-color 0.2s, box-shadow 0.2s;
}
.poe1 .cover {
  background:
    repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.025) 0 2px, transparent 2px 12px),
    radial-gradient(120% 80% at 50% 110%, #2a0c07 0%, transparent 60%),
    linear-gradient(170deg, #3b1a12 0%, #1c0d09 55%, #0e0705 100%);
}
.poe2 .cover {
  background:
    repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.025) 0 2px, transparent 2px 12px),
    radial-gradient(120% 80% at 50% 110%, #06141c 0%, transparent 60%),
    linear-gradient(170deg, #17323f 0%, #0c1a22 55%, #060c10 100%);
}
.cover-card:hover .cover { transform: translateY(-4px); border-color: var(--gold); box-shadow: 0 16px 40px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(232, 200, 115, 0.25), 0 0 30px rgba(201, 162, 75, 0.18); }
.cover-card.current .cover { border-color: var(--gold); }
.cover-card.busy { opacity: 0.6; pointer-events: none; }
.official { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.custom { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; padding: 14% 10%; filter: drop-shadow(0 6px 18px rgba(0, 0, 0, 0.8)); }
.custom.fill { object-fit: cover; padding: 0; filter: none; }
.cover-tools {
  position: absolute; right: 10px; bottom: 10px; z-index: 3; display: flex; gap: 6px;
  opacity: 0; transition: opacity 0.15s;
}
.cover-card:hover .cover-tools { opacity: 1; }
.tool {
  width: 30px; height: 30px; border-radius: 8px; display: grid; place-items: center;
  background: rgba(10, 10, 12, 0.8); border: 1px solid rgba(255, 255, 255, 0.15); color: var(--gold-2);
}
.tool:hover { border-color: var(--gold); background: rgba(30, 25, 18, 0.95); }
.tool svg { width: 16px; height: 16px; }
.art { position: absolute; left: 0; right: 0; top: 4%; width: 100%; height: 75%; }
.plat {
  position: absolute; top: 10px; right: 10px; z-index: 2; padding: 2px 10px; border-radius: 8px;
  background: rgba(10, 10, 12, 0.75); border: 1px solid rgba(255, 255, 255, 0.12); color: #e9e2d6; font-weight: 700; font-size: 12.5px;
}
.using {
  position: absolute; top: 10px; left: 10px; z-index: 2; padding: 2px 10px; border-radius: 8px;
  background: var(--gold-grad); color: #1d1606; font-weight: 700; font-size: 12px;
}
.title {
  position: absolute; left: 0; right: 0; bottom: 18px; text-align: center; font-family: var(--display);
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.9);
}
.t1 { display: block; font-size: 25px; font-weight: 700; letter-spacing: 1.5px; color: var(--gold-3); }
.t2 { display: block; font-size: 40px; line-height: 0.9; font-weight: 900; color: var(--gold-2); }
.poe1 .title { bottom: 34px; }
.meta { padding: 12px 4px 0; }
.name { font-weight: 700; font-size: 17px; }
.sub { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 13px; margin-top: 3px; }
.sub.dim { color: var(--dim); padding-left: 13px; }
.dot { width: 7px; height: 7px; border-radius: 50%; border: 1.5px solid var(--gold); }
.current .dot { background: var(--gold); }
.current .name { color: var(--gold-2); }
</style>
