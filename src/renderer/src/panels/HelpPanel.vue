<script setup lang="ts">
// Ayuda: preguntas frecuentes (con buscador) y botón para volver a ver el tutorial.
import { computed, ref } from 'vue'
import { ChevronDown, GraduationCap, Search } from 'lucide-vue-next'
import { api, state } from '../store'
import { prettyKey, tutorialOpen } from '../modules'
import { tr } from '../../../shared/i18n'

const REPO = 'https://github.com/Aaroncrowcito/poe-totally-tool'
const key = (k: keyof NonNullable<typeof state.settings>['hotkeys']) => prettyKey(state.settings?.hotkeys[k])

interface Faq {
  q: string
  a: string[]
}
interface Group {
  name: string
  items: Faq[]
}

const GROUPS = computed<Group[]>(() => [
  {
    name: tr('General'),
    items: [
      {
        q: tr('¿Me pueden banear por usarla?'),
        a: [
          tr('La app sigue las normas de GGG para herramientas externas: no lee la memoria del juego, no automatiza nada y cada tecla hace una sola acción (copiar el objeto, pegar un regex…).'),
          tr('Lo que sabe del juego lo saca del Client.txt (el registro que escribe el propio juego), del portapapeles y de las APIs públicas de trade y poe.ninja. No está afiliada ni respaldada por Grinding Gear Games.'),
        ],
      },
      {
        q: tr('¿Hace falta cuenta? ¿Tiene anuncios o recoge datos?'),
        a: [tr('No. No hay inicio de sesión, ni anuncios, ni telemetría. Es gratis y de código abierto.')],
      },
      {
        q: tr('¿Dónde se guardan mis datos?'),
        a: [tr('Todo se queda en tu ordenador: ajustes, builds, historial de Balance… Nada se sube a ningún servidor.')],
      },
      {
        q: tr('¿Cómo se actualiza?'),
        a: [tr('Sola: cuando hay una versión nueva se descarga en segundo plano y aparece un aviso arriba, junto al nombre del juego. Al pulsarlo se instala y la app se vuelve a abrir.')],
      },
      {
        q: tr('¿Funciona con Path of Exile 1?'),
        a: [tr('Está en desarrollo (work in progress): por ahora en PoE1 solo está Regex. Elige el juego arriba a la izquierda; el resto de herramientas son de PoE2.')],
      },
    ],
  },
  {
    name: tr('Overlay, precios y leveo'),
    items: [
      {
        q: tr('No me sale el overlay encima del juego'),
        a: [
          tr('El juego tiene que estar en ventana sin bordes (Opciones → Gráficos → Modo de pantalla). En pantalla completa exclusiva Windows no deja dibujar encima.'),
          tr('Comprueba el atajo ({v}) en Ajustes y que el título de la ventana del juego sea el correcto.', { v: key('toggleOverlay') }),
        ],
      },
      {
        q: tr('El precio de objeto no hace nada'),
        a: [
          tr('Pon el ratón encima del objeto con el juego en primer plano y pulsa {v}. La app copia el texto del objeto (como hace el juego con Ctrl+C) y lo busca.', { v: key('priceCheck') }),
          tr('Si haces muchas búsquedas seguidas, trade te hace esperar un poco: la app respeta sus límites y te avisa.'),
        ],
      },
      {
        q: tr('La guía de leveo no avanza sola'),
        a: [
          tr('Avanza leyendo el Client.txt del juego. En Inicio verás si lo encuentra; si no, ponle la ruta en Ajustes (está en la carpeta logs del juego).'),
          tr('También puedes moverte a mano con {v} y {v2}.', { v: key('guidePrev'), v2: key('guideNext') }),
        ],
      },
      {
        q: tr('¿Puedo cambiar los atajos?'),
        a: [tr('Sí, todos, en Ajustes. Si uno no funciona, puede que otra app ya lo esté usando.')],
      },
    ],
  },
  {
    name: tr('Builds y crafteo'),
    items: [
      {
        q: tr('¿De dónde salen los cálculos de daño y defensa?'),
        a: [
          tr('Del motor oficial de Path of Building PoE2 (código abierto), el mismo que usa el programa de escritorio. Se descarga una vez (unos 48 MB) y se actualiza solo.'),
          tr('Para no gastar memoria, el motor se cierra solo tras 10 minutos sin usarlo y vuelve a arrancar cuando lo necesitas.'),
        ],
      },
      {
        q: tr('¿Qué códigos de build puedo pegar?'),
        a: [tr('Códigos de Path of Building y enlaces de Maxroll, pobb.in, poe.ninja y poe2db.')],
      },
      {
        q: tr('¿Las probabilidades del crafteo son exactas?'),
        a: [tr('Son orientativas: los mods y tiers son los reales, pero GGG no publica el peso de cada mod, así que todos cuentan igual.')],
      },
    ],
  },
  {
    name: tr('Economía y Balance'),
    items: [
      {
        q: tr('¿De dónde salen los precios y cada cuánto se actualizan?'),
        a: [tr('De poe.ninja, que recoge el mercado de intercambio y los anuncios de trade. La app los guarda unos minutos para no pedirlos a cada momento; el botón de recargar fuerza una lectura nueva.')],
      },
      {
        q: tr('Un único tiene un precio absurdo'),
        a: [tr('Pasa cuando hay muy pocos anuncios (uno o dos jugadores piden lo que quieren). Esos se marcan como poco fiables y vienen ocultos; fíate más de los que tienen muchos anuncios.')],
      },
      {
        q: tr('¿Por qué Balance me pide la cuenta y no la saca del juego?'),
        a: [
          tr('El juego no la escribe en ningún sitio que la app pueda leer: el Client.txt solo tiene el nombre del personaje, y trade busca por cuenta (Nombre#1234). La única forma sería iniciar sesión con GGG, y la app no pide cuenta.'),
          tr('Solo la escribes una vez: se recuerda.'),
        ],
      },
      {
        q: tr('Balance no ve todo lo que tengo'),
        a: [
          tr('PoE2 no deja a herramientas externas leer el alijo: la app busca en trade lo que tienes anunciado. Solo se ve lo que está en pestañas públicas (premium) con precio; puedes poner 1 mirror para que nadie lo compre.'),
          tr('Trade tarda unos minutos en ver los cambios, y solo enseña 100 objetos por búsqueda: con mucho, la app parte la búsqueda por categorías, pero puede faltar algo.'),
        ],
      },
      {
        q: tr('El tipo de una pestaña sale mal'),
        a: [tr('Trade no dice de qué tipo es cada pestaña, así que se deduce por lo que tiene: una pestaña prémium llena solo de moneda se verá como de moneda. No afecta al valor.')],
      },
      {
        q: tr('¿Por qué valorar raros y únicos va tan despacio?'),
        a: [tr('Cada objeto es una búsqueda de parecidos en trade, y GGG permite unas 30 cada 5 minutos. Por eso va a petición y puedes elegir qué pestañas valorar.')],
      },
    ],
  },
  {
    name: tr('Problemas'),
    items: [
      {
        q: tr('Algo no funciona o tengo una idea'),
        a: [tr('Cuéntalo en GitHub (Issues): {REPO}', { REPO })],
      },
    ],
  },
])

const q = ref('')
const open = ref<string | null>(null)
const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const filtered = computed(() => {
  const n = norm(q.value.trim())
  if (!n) return GROUPS.value
  return GROUPS.value
    .map((g) => ({ ...g, items: g.items.filter((f) => norm(f.q + ' ' + f.a.join(' ')).includes(n)) }))
    .filter((g) => g.items.length)
})
const isOpen = (f: Faq) => !!q.value.trim() || open.value === f.q
/** Enlaza la URL del repositorio dentro de una respuesta. */
const parts = (t: string) => t.split(REPO)
</script>

<template>
  <div class="help">
    <div class="head">
      <div>
        <h2>{{ $t('Ayuda') }}</h2>
        <p class="muted small">{{ $t('Preguntas frecuentes sobre la app. ¿No encuentras lo tuyo? Pregunta en GitHub.') }}</p>
      </div>
      <span class="grow" />
      <button class="btn" @click="tutorialOpen = true"><GraduationCap />{{ $t('Ver el tutorial') }}</button>
    </div>

    <div class="search">
      <Search />
      <input v-model="q" :placeholder="$t('Buscar en las preguntas…')" spellcheck="false" />
    </div>

    <p v-if="!filtered.length" class="muted">{{ $t('Nada coincide con «{q}».', { q }) }}</p>

    <section v-for="g in filtered" :key="g.name">
      <h3>{{ g.name }}</h3>
      <div class="faq card">
        <div v-for="f in g.items" :key="f.q" :class="['qa', { open: isOpen(f) }]">
          <button class="q" :aria-expanded="isOpen(f)" @click="open = open === f.q ? null : f.q">
            <span>{{ f.q }}</span>
            <ChevronDown />
          </button>
          <div v-if="isOpen(f)" class="a">
            <p v-for="(p, k) in f.a" :key="k">
              <template v-for="(x, j) in parts(p)" :key="j">
                <a v-if="j > 0" href="#" @click.prevent="api.openExternal(REPO + '/issues')">{{ REPO.replace('https://', '') }}</a>{{ x }}
              </template>
            </p>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.head { display: flex; align-items: flex-start; gap: 12px; }
.head h2 { margin-bottom: 2px; }
.search { position: relative; max-width: 420px; margin: 10px 0 4px; }
.search svg { position: absolute; z-index: 1; left: 9px; top: 50%; transform: translateY(-50%); width: 15px; height: 15px; color: var(--muted); }
.search input { padding-left: 30px; }
.faq { padding: 0; overflow: hidden; }
.qa + .qa { border-top: 1px solid var(--line); }
.q { width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px 14px; background: transparent; border: 0; color: var(--text); font: inherit; font-size: 14px; text-align: left; cursor: pointer; }
.q:hover { background: rgba(255, 255, 255, 0.025); }
.q span { flex: 1; }
.q svg { width: 16px; height: 16px; color: var(--muted); transition: transform 0.15s; flex: none; }
.qa.open .q { color: var(--gold-2); }
.qa.open .q svg { transform: rotate(180deg); }
.a { padding: 0 14px 12px; color: var(--muted); }
.a p { margin: 0 0 6px; }
.a a { color: var(--gold-2); }
</style>
