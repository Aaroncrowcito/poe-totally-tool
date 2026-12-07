<script setup lang="ts">
// Árbol de pasivas en SVG. Una build (nodos asignados en dorado) o dos superpuestas
// (dorado = en las dos, azul = solo la guía / te falta, rojo = solo tú). La rueda hace
// zoom, arrastrar mueve el árbol y al pasar el ratón por un nodo se ven sus stats.
// La ascendencia de la build se dibuja en el centro del árbol, como en el juego.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { PobChange, PobTreeGeometry, PobTreeNode } from '../../../../shared/pob'
import { formatPob } from '../../../../shared/pob'
import { statLabel } from '../../pob/labels'
import { tr } from '../../../../shared/i18n'

export interface TreeViewState { x: number; y: number; s: number }

const props = defineProps<{
  geom: PobTreeGeometry
  ascendancy: string
  /** Nodos de la build principal (o de la guía, si hay `other`). */
  alloc: number[]
  /** Nodos de tu build: activa el modo superpuesto. */
  other?: number[]
  overrides?: Record<string, { name: string; stats: string[] }>[]
  /** Vista compartida (para mover los dos árboles a la vez). */
  view: TreeViewState
  /** Nodos a encuadrar al ajustar la vista. */
  focus: number[]
  title?: string
  height?: number
  /** Modo edición: clic asigna o quita nodos (lo hace el padre). */
  editable?: boolean
  /** Camino que se asignaría (o quitaría) con el nodo bajo el ratón y lo que cambia. */
  preview?: { id: number; path: number[]; alloc: boolean; node?: PobChange[]; total?: PobChange[]; reachable: boolean } | null
  /** Nodos resaltados (búsqueda). */
  highlight?: number[]
  /** Joyas puestas en engarces: id -> nombre. */
  jewels?: Record<string, string>
  /** Nodos solo de un set de armas: id -> 1 o 2. */
  ws?: Record<string, number>
}>()
const emit = defineEmits<{ hoverNode: [id: number | null]; nodeClick: [id: number]; nodeContext: [id: number] }>()

type State = 'off' | 'on' | 'g' | 'm' | 'pa' | 'pr'
interface P { x: number; y: number; r: number; n: PobTreeNode }

const RADIUS: Record<string, number> = { Normal: 26, Notable: 44, Keystone: 66, Socket: 44, ClassStart: 54, AscendClassStart: 40 }
const ASC_R = 1150

// ---------- posiciones (con la ascendencia trasladada al centro) ----------
const layout = computed(() => {
  const nodes = props.geom.nodes
  const asc = nodes.filter((n) => n.a === props.ascendancy)
  let k = 1, cx = 0, cy = 0
  if (asc.length) {
    const xs = asc.map((n) => n.x), ys = asc.map((n) => n.y)
    cx = (Math.min(...xs) + Math.max(...xs)) / 2
    cy = (Math.min(...ys) + Math.max(...ys)) / 2
    const half = Math.max(...asc.map((n) => Math.hypot(n.x - cx, n.y - cy))) + 60
    k = Math.min(1, ASC_R / half)
  }
  const pos = new Map<number, P>()
  for (const n of nodes) {
    const r = RADIUS[n.t] ?? 26
    if (n.a) {
      if (n.a !== props.ascendancy) continue
      pos.set(n.id, { x: (n.x - cx) * k, y: (n.y - cy) * k, r: r * Math.max(k, 0.8), n })
    } else pos.set(n.id, { x: n.x, y: n.y, r, n })
  }
  return { pos, k, hasAsc: asc.length > 0 }
})

const setA = computed(() => new Set(props.alloc))
const setB = computed(() => (props.other ? new Set(props.other) : null))
const setP = computed(() => (props.preview ? new Set(props.preview.path) : null))
const setH = computed(() => new Set(props.highlight ?? []))
function stateOf(id: number): State {
  if (setP.value?.has(id)) return props.preview!.alloc ? 'pr' : 'pa'
  const a = setA.value.has(id)
  const b = setB.value
  if (!b) return a ? 'on' : 'off'
  const m = b.has(id)
  return a && m ? 'on' : a ? 'g' : m ? 'm' : 'off'
}

// ---------- dibujo: pocos <path> grandes, que el SVG pinta rápido ----------
const paths = computed(() => {
  const { pos, k } = layout.value
  const edges: Record<State, string[]> = { off: [], on: [], g: [], m: [], pa: [], pr: [] }
  for (const [a, b, r, sweep] of props.geom.edges) {
    const p = pos.get(a), q = pos.get(b)
    if (!p || !q) continue
    if (!!p.n.a !== !!q.n.a) continue
    const sa = stateOf(a), sb = stateOf(b)
    const prev = sa === 'pa' || sa === 'pr' ? sa : sb === 'pa' || sb === 'pr' ? sb : null
    const st: State = prev && sa !== 'off' && sb !== 'off' ? prev : sa === sb ? sa : sa !== 'off' && sb !== 'off' ? 'on' : 'off'
    const rr = p.n.a ? r * k : r
    edges[st].push(rr ? `M${p.x | 0} ${p.y | 0}A${rr | 0} ${rr | 0} 0 0 ${sweep} ${q.x | 0} ${q.y | 0}` : `M${p.x | 0} ${p.y | 0}L${q.x | 0} ${q.y | 0}`)
  }
  const circ = (p: P, r = p.r) => `M${(p.x - r) | 0} ${p.y | 0}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
  const nodes: Record<State, string[]> = { off: [], on: [], g: [], m: [], pa: [], pr: [] }
  const rings: string[] = []
  const marks: string[] = []
  const jewel: string[] = []
  const w1: string[] = []
  const w2: string[] = []
  for (const p of pos.values()) {
    nodes[stateOf(p.n.id)].push(circ(p))
    if (p.n.t === 'Notable' || p.n.t === 'Keystone') rings.push(circ(p, p.r + 14))
    if (setH.value.has(p.n.id)) marks.push(circ(p, p.r + 34))
    if (props.jewels?.[String(p.n.id)]) jewel.push(circ(p, p.r * 0.55))
    const w = props.ws?.[String(p.n.id)]
    if (w === 1) w1.push(circ(p, p.r + 8))
    else if (w === 2) w2.push(circ(p, p.r + 8))
  }
  const j = (o: Record<State, string[]>) => ({ off: o.off.join(''), on: o.on.join(''), g: o.g.join(''), m: o.m.join(''), pa: o.pa.join(''), pr: o.pr.join('') })
  return { edges: j(edges), nodes: j(nodes), rings: rings.join(''), marks: marks.join(''), jewel: jewel.join(''), w1: w1.join(''), w2: w2.join('') }
})

// ---------- vista: tamaño, ajuste, zoom y arrastre ----------
const box = ref<HTMLDivElement>()
const size = ref({ w: 600, h: props.height ?? 520 })
let ro: ResizeObserver | null = null

function fit() {
  const pts = props.focus.map((id) => layout.value.pos.get(id)).filter((p): p is P => !!p)
  if (layout.value.hasAsc) pts.push({ x: -ASC_R, y: -ASC_R, r: 0 } as P, { x: ASC_R, y: ASC_R, r: 0 } as P)
  const [x0, y0, x1, y1] = pts.length
    ? [Math.min(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.y))]
    : props.geom.bounds
  props.view.x = (x0 + x1) / 2
  props.view.y = (y0 + y1) / 2
  props.view.s = Math.min(size.value.w / (x1 - x0 + 800), size.value.h / (y1 - y0 + 800))
}
onMounted(() => {
  ro = new ResizeObserver(([e]) => {
    size.value = { w: e.contentRect.width, h: e.contentRect.height }
    if (!props.view.s) fit()
  })
  ro.observe(box.value!)
})
onBeforeUnmount(() => ro?.disconnect())

const viewBox = computed(() => {
  const { x, y, s } = props.view
  const w = size.value.w / (s || 0.03), h = size.value.h / (s || 0.03)
  return `${x - w / 2} ${y - h / 2} ${w} ${h}`
})
const toTree = (e: { clientX: number; clientY: number }) => {
  const r = box.value!.getBoundingClientRect()
  return { x: props.view.x + (e.clientX - r.left - r.width / 2) / props.view.s, y: props.view.y + (e.clientY - r.top - r.height / 2) / props.view.s }
}
function zoom(f: number, e?: WheelEvent) {
  const s = Math.min(1.2, Math.max(0.012, props.view.s * f))
  if (e) {
    const p = toTree(e)
    const r = box.value!.getBoundingClientRect()
    props.view.x = p.x - (e.clientX - r.left - r.width / 2) / s
    props.view.y = p.y - (e.clientY - r.top - r.height / 2) / s
  }
  props.view.s = s
}
const onWheel = (e: WheelEvent) => zoom(Math.exp(-e.deltaY * 0.0015), e)

let drag: { x: number; y: number; moved: boolean } | null = null
function down(e: PointerEvent) {
  if (e.button !== 0) return
  drag = { x: e.clientX, y: e.clientY, moved: false }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y
    if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true
    props.view.x -= dx / props.view.s
    props.view.y -= dy / props.view.s
    drag.x = e.clientX
    drag.y = e.clientY
    hover.value = null
    return
  }
  pick(e)
}
function up() {
  if (drag && !drag.moved && hover.value && props.editable) emit('nodeClick', hover.value.p.n.id)
  drag = null
}
function context() {
  if (hover.value && props.editable) emit('nodeContext', hover.value.p.n.id)
}

// ---------- nodo bajo el ratón (rejilla para no recorrer 4.500 nodos) ----------
const CELL = 400
const grid = computed(() => {
  const g = new Map<string, P[]>()
  for (const p of layout.value.pos.values()) {
    const key = `${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)}`
    const l = g.get(key)
    if (l) l.push(p)
    else g.set(key, [p])
  }
  return g
})
const hover = ref<{ p: P; x: number; y: number } | null>(null)
function pick(e: PointerEvent) {
  const t = toTree(e)
  const reach = Math.max(70, 9 / props.view.s)
  const span = Math.ceil(reach / CELL)
  const gx = Math.floor(t.x / CELL), gy = Math.floor(t.y / CELL)
  let best: P | null = null, bd = Infinity
  for (let i = -span; i <= span; i++)
    for (let j = -span; j <= span; j++)
      for (const p of grid.value.get(`${gx + i},${gy + j}`) ?? []) {
        const d = Math.hypot(p.x - t.x, p.y - t.y) - p.r
        if (d < bd) (bd = d), (best = p)
      }
  const next = best && bd < reach ? { p: best, x: e.clientX, y: e.clientY } : null
  if (next?.p.n.id !== hover.value?.p.n.id) emit('hoverNode', next ? next.p.n.id : null)
  hover.value = next
}
/** Centra la vista en un nodo (para la búsqueda). */
function centerOn(id: number) {
  const p = layout.value.pos.get(id)
  if (!p) return
  props.view.x = p.x
  props.view.y = p.y
  props.view.s = Math.max(props.view.s, 0.12)
}
watch(() => props.geom, () => (hover.value = null))

const TYPE_ES: Record<string, string> = { Normal: tr('Pasiva'), Notable: 'Notable', Keystone: 'Keystone', Socket: tr('Engarce de joya'), ClassStart: tr('Inicio de clase'), AscendClassStart: tr('Ascendencia') }
const tip = computed(() => {
  if (!hover.value) return null
  const n = hover.value.p.n
  const ov = props.overrides?.map((o) => o[String(n.id)]).find(Boolean)
  const st = stateOf(n.id)
  const state = props.other
    ? ({ on: tr('En la guía y en tu build'), g: tr('Te falta: está en la guía'), m: tr('Solo en tu build'), off: '' } as Record<string, string>)[st] ?? ''
    : st === 'on' || st === 'pr' ? tr('Asignado') : ''
  const pv = props.preview && props.preview.id === n.id ? props.preview : null
  const fmtC = (c: PobChange) => ({
    label: statLabel(c.label), value: formatPob(c.diff, c.fmt, c.pc, true), better: c.better,
  })
  const hint = !props.editable ? '' : pv && !pv.reachable ? tr('No está conectado a tu árbol')
    : n.attr ? (pv?.alloc ? tr('Clic: quitar · Clic derecho: cambiar atributo') : tr('Clic: asignar · Clic derecho: cambiar atributo'))
    : pv?.alloc ? (pv.path.length > 1 ? tr('Clic: quitar (y {n} que dependen de él)', { n: pv.path.length - 1 }) : tr('Clic: quitar')) : pv ? (pv.path.length === 1 ? tr('Clic: asignar (1 punto)') : tr('Clic: asignar ({n} puntos)', { n: pv.path.length })) : ''
  return {
    name: ov?.name ?? n.n,
    type: n.a ? `${TYPE_ES[n.t] ?? n.t} · ${n.a}` : (TYPE_ES[n.t] ?? n.t),
    stats: ov?.stats ?? n.s ?? [],
    state, cls: st, hint,
    jewel: props.jewels?.[String(n.id)] ?? '',
    ws: props.ws?.[String(n.id)] ?? 0,
    changes: pv ? (pv.node ?? []).slice(0, 10).map(fmtC) : [],
    total: pv && pv.total && pv.path.length > 1 ? pv.total.slice(0, 8).map(fmtC) : [],
    loading: props.editable && !pv,
    style: {
      left: (hover.value.x + 330 > window.innerWidth ? hover.value.x - 324 : hover.value.x + 16) + 'px',
      top: Math.min(hover.value.y + 12, window.innerHeight - 140) + 'px',
    },
  }
})
defineExpose({ fit, centerOn })
</script>

<template>
  <div class="tv">
    <div v-if="title" class="tv-title">{{ title }}</div>
    <div
      ref="box"
      class="canvas"
      :style="{ height: (height ?? 520) + 'px' }"
      @wheel.prevent="onWheel"
      @pointerdown="down"
      @pointermove="move"
      @pointerup="up"
      @pointerleave="hover = null; emit('hoverNode', null)"
      @contextmenu.prevent="context"
    >
      <svg :viewBox="viewBox" preserveAspectRatio="xMidYMid meet">
        <circle v-if="layout.hasAsc" cx="0" cy="0" :r="1250" class="asc-bg" />
        <g fill="none" stroke-linecap="round">
          <path :d="paths.edges.off" class="e-off" vector-effect="non-scaling-stroke" />
          <path :d="paths.edges.m" class="e-m" vector-effect="non-scaling-stroke" />
          <path :d="paths.edges.g" class="e-g" vector-effect="non-scaling-stroke" />
          <path :d="paths.edges.on" class="e-on" vector-effect="non-scaling-stroke" />
          <path :d="paths.edges.pa" class="e-pa" vector-effect="non-scaling-stroke" />
          <path :d="paths.edges.pr" class="e-pr" vector-effect="non-scaling-stroke" />
        </g>
        <path :d="paths.rings" class="ring" vector-effect="non-scaling-stroke" />
        <path :d="paths.nodes.off" class="n-off" vector-effect="non-scaling-stroke" />
        <path :d="paths.nodes.m" class="n-m" vector-effect="non-scaling-stroke" />
        <path :d="paths.nodes.g" class="n-g" vector-effect="non-scaling-stroke" />
        <path :d="paths.nodes.on" class="n-on" vector-effect="non-scaling-stroke" />
        <path :d="paths.nodes.pa" class="n-pa" vector-effect="non-scaling-stroke" />
        <path :d="paths.nodes.pr" class="n-pr" vector-effect="non-scaling-stroke" />
        <path :d="paths.jewel" class="jw" vector-effect="non-scaling-stroke" />
        <path :d="paths.w1" class="w1" vector-effect="non-scaling-stroke" />
        <path :d="paths.w2" class="w2" vector-effect="non-scaling-stroke" />
        <path :d="paths.marks" class="mk" vector-effect="non-scaling-stroke" />
        <circle v-if="hover" :cx="hover.p.x" :cy="hover.p.y" :r="hover.p.r + 24" class="hl" vector-effect="non-scaling-stroke" />
      </svg>
      <div class="tools" @pointerdown.stop>
        <button :title="$t('Acercar')" @click.stop="zoom(1.4)">+</button>
        <button :title="$t('Alejar')" @click.stop="zoom(1 / 1.4)">−</button>
        <button :title="$t('Encuadrar la build')" @click.stop="fit()">⤢</button>
      </div>
    </div>
    <Teleport to="body">
      <div v-if="tip" class="ntip" :style="tip.style">
        <div class="nname">{{ $gn(tip.name) }}</div>
        <div class="ntype">{{ tip.type }}</div>
        <div v-for="(s, i) in tip.stats" :key="i" class="nstat">{{ $gm(s) }}</div>
        <div v-if="tip.jewel" class="njewel">{{ $t('Joya: {jewel}', { jewel: tip.jewel }) }}</div>
        <div v-if="tip.ws" :class="['nws', 'w' + tip.ws]">{{ $t('Solo en el set de armas {ws}', { ws: tip.ws }) }}</div>
        <div v-if="tip.state" :class="['nstate', tip.cls]">{{ tip.state }}</div>
        <template v-if="tip.changes.length">
          <div class="nsub">{{ tip.cls === 'pr' ? $t('Quitarlo te da') : $t('Asignarlo te da') }}</div>
          <div v-for="c in tip.changes" :key="c.label" :class="['nchg', c.better ? 'up' : 'down']">{{ c.value }} {{ c.label }}</div>
        </template>
        <template v-if="tip.total.length">
          <div class="nsub">{{ $t('Con todo el camino') }}</div>
          <div v-for="c in tip.total" :key="c.label" :class="['nchg', c.better ? 'up' : 'down']">{{ c.value }} {{ c.label }}</div>
        </template>
        <div v-if="tip.loading" class="nsub">{{ $t('Calculando…') }}</div>
        <div v-else-if="editable && tip.cls !== 'off' && !tip.changes.length && !tip.total.length && tip.hint && tip.hint !== $t('No está conectado a tu árbol')" class="nsub">{{ $t('No cambia ninguna stat que calcule PoB') }}</div>
        <div v-if="tip.hint" class="nhint">{{ tip.hint }}</div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.tv { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.tv-title { font-family: 'Fontin SmallCaps', var(--font); color: var(--gold); font-size: 16px; text-align: center; }
.canvas {
  position: relative; border-radius: 10px; overflow: hidden; cursor: grab; touch-action: none;
  background: radial-gradient(ellipse at center, #15120e 0%, #0a0908 70%); border: 1px solid var(--line);
}
.canvas:active { cursor: grabbing; }
svg { width: 100%; height: 100%; display: block; }
.asc-bg { fill: rgba(201, 162, 75, 0.04); stroke: rgba(201, 162, 75, 0.25); stroke-width: 1px; }
.e-off { stroke: #3b352b; stroke-width: 1.3px; }
.e-on { stroke: #d8b25a; stroke-width: 3px; }
.e-g { stroke: #6aa7ff; stroke-width: 3px; }
.e-m { stroke: #e06c5f; stroke-width: 3px; }
.ring { fill: none; stroke: #6c5d3e; stroke-width: 1.2px; }
.n-off { fill: #1f1b16; stroke: #5d5242; stroke-width: 1px; }
.n-on { fill: #d8b25a; stroke: #fbe3a0; stroke-width: 1px; }
.n-g { fill: #2c5ea8; stroke: #8dbcff; stroke-width: 1px; }
.n-m { fill: #93372c; stroke: #f08a7e; stroke-width: 1px; }
.hl { fill: none; stroke: #fff; stroke-width: 2px; }
.e-pa { stroke: #6fcf7f; stroke-width: 3.4px; }
.e-pr { stroke: #e06c5f; stroke-width: 3.4px; stroke-dasharray: 6 4; }
.n-pa { fill: #2f7a3c; stroke: #a6f0b2; stroke-width: 1px; }
.n-pr { fill: #7a2c24; stroke: #f08a7e; stroke-width: 1px; }
.jw { fill: #b26ad8; stroke: none; }
.w1 { fill: none; stroke: #e06c5f; stroke-width: 2px; }
.w2 { fill: none; stroke: #6fcf7f; stroke-width: 2px; }
.mk { fill: none; stroke: #5fd6e0; stroke-width: 2.4px; }
.tools { position: absolute; right: 8px; top: 8px; display: flex; flex-direction: column; gap: 4px; }
.tools button {
  width: 28px; height: 28px; border-radius: 7px; border: 1px solid var(--line); background: rgba(20, 18, 15, 0.85);
  color: var(--gold-2); font-size: 16px; cursor: pointer; line-height: 1;
}
.tools button:hover { border-color: var(--gold); }
.ntip {
  position: fixed; z-index: 1000; pointer-events: none; width: 310px; padding: 8px 12px; border-radius: 6px;
  background: rgba(8, 8, 10, 0.96); border: 1px solid #6c5d3e; box-shadow: 0 8px 26px rgba(0, 0, 0, 0.7);
}
.nname { font-family: 'Fontin SmallCaps', var(--font); color: #e8d2a0; font-size: 16px; }
.ntype { color: #7f7f7f; font-size: 12px; margin-bottom: 4px; }
.nstat { color: #8888ff; font-size: 13.5px; line-height: 1.35; }
.nstate { margin-top: 6px; font-size: 12.5px; }
.nstate.on { color: #d8b25a; }
.nstate.g { color: #8dbcff; }
.nstate.m { color: #f08a7e; }
.nstate.pr { color: #d8b25a; }
.nws { font-size: 12.5px; margin-top: 4px; }
.nws.w1 { color: #f08a7e; }
.nws.w2 { color: #8fd18a; }
.njewel { color: #b26ad8; font-size: 13px; margin-top: 4px; }
.nsub { margin-top: 7px; color: #7f7f7f; font-size: 12px; border-top: 1px solid #2c271f; padding-top: 5px; }
.nchg { font-size: 13px; line-height: 1.35; }
.nchg.up { color: #6fcf7f; }
.nchg.down { color: #e06c5f; }
.nhint { margin-top: 7px; color: var(--gold-2); font-size: 12px; }
</style>
