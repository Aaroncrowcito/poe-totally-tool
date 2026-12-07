import { tr } from './i18n'
// Formato de guía de Exile UI (https://github.com/Lailloken/Exile-UI, MIT).
// Una guía es una lista de secciones (actos); cada sección, una lista de páginas;
// cada página, unas pocas líneas con un pequeño lenguaje de marcado:
//
//   areaid<ID> ;; nombre    zona (se muestra el nombre de areas.json)
//   (img:NOMBRE)            icono
//   (quest:objeto)          objeto de misión (verde)
//   (color:HEX|nombre)      color del fragmento
//   (hint)_                 línea de pista (más pequeña, sangrada)
//   kill X / arena:X        jefe (naranja)
//   <algo>                  equipo / elección (amarillo)
//   optional: / leaguestart: / twinkrun:   líneas condicionales
//
// La página avanza cuando entras en la zona de su última línea con areaid.

export type RawPage = string[] | { condition: [string, string]; lines: string[] }
export type RawGuide = RawPage[][]

export interface Area {
  id: string
  name: string
  /** "13+ | 14": nivel recomendado al entrar | al salir */
  recommendation?: string
}

export interface GuideOptions {
  /** Mostrar pasos de inicio de liga (y ocultar los de twink). */
  leagueStart: boolean
  /** Mostrar pasos opcionales. */
  optionals: boolean
}

export interface GuidePage {
  /** Índice global en la guía completa (estable aunque cambien las opciones). */
  index: number
  section: number
  /** Líneas visibles con las opciones actuales. */
  lines: string[]
  /** Zona cuya entrada completa esta página. */
  target?: string
  visible: boolean
}

export type GuidePart =
  | { type: 'img'; name: string }
  | { type: 'text'; text: string; color: string; hint?: string; space: boolean }

export interface GuideLine {
  hint: boolean
  optional: boolean
  parts: GuidePart[]
}

const PREFIXES = ['optional:', 'leaguestart:', 'twinkrun:']

const isHint = (l: string) => l.includes('(hint)_')
const has = (l: string, p: string) => l.includes(p)

/** ¿Se muestra esta línea con estas opciones? (las pistas heredan de su línea padre) */
function lineVisible(line: string, parent: string | undefined, o: GuideOptions): boolean {
  const check = (l: string) =>
    !(
      (!o.optionals && has(l, 'optional:')) ||
      (!o.leagueStart && has(l, 'leaguestart:')) ||
      (o.leagueStart && has(l, 'twinkrun:'))
    )
  return check(line) && (!isHint(line) || parent === undefined || check(parent))
}

export function targetOf(lines: string[]): string | undefined {
  let target: string | undefined
  for (const l of lines) {
    if (isHint(l)) continue
    const m = /areaid(\S+)/.exec(l)
    if (m) target = m[1].toLowerCase()
  }
  return target
}

export function flattenGuide(guide: RawGuide, o: GuideOptions): GuidePage[] {
  const pages: GuidePage[] = []
  guide.forEach((section, s) => {
    for (const raw of section) {
      let lines = Array.isArray(raw) ? raw : raw.lines
      let visible = true
      if (!Array.isArray(raw)) {
        const [key, value] = raw.condition
        if (key === 'league-start') visible = (value === 'yes') === o.leagueStart
      }
      let parent: string | undefined
      lines = lines.filter((l) => {
        if (!isHint(l)) parent = l
        return lineVisible(l, isHint(l) ? parent : undefined, o)
      })
      // Páginas que solo contienen el marcador final no se muestran.
      if (!lines.length) visible = false
      pages.push({ index: pages.length, section: s, lines, target: targetOf(lines), visible })
    }
  })
  return pages
}

// ---------- Zonas y actos ----------

export function buildAreaIndex(areas: Area[][]): Map<string, Area> {
  const map = new Map<string, Area>()
  for (const group of areas) for (const a of group) map.set(a.id.toLowerCase(), a)
  return map
}

/** Acto al que pertenece un ID de zona ("g2_4" -> "2", "p1_3" -> "I"). */
export function actOf(areaId: string | undefined): string | undefined {
  if (!areaId) return undefined
  const id = areaId.toLowerCase()
  let m = /^g(\d+)_/.exec(id)
  if (m) return m[1]
  m = /^p(\d+)_/.exec(id)
  if (m) return 'I'
  if (id.startsWith('g_endgame')) return 'E'
  return undefined
}

export function actLabel(act: string | undefined): string {
  if (act === 'I') return tr('Interludio')
  if (act === 'E') return 'Endgame'
  return act ? `Acto ${act}` : ''
}

export const SECTION_LABELS = [tr('Acto 1'), tr('Acto 2'), tr('Acto 3'), tr('Acto 4'), tr('Interludio'), tr('Interludio II'), tr('Interludio III')]

/** "13+ | 14" -> { enter: 13, leave: 14 } */
export function parseRecommendation(r?: string): { enter: number; leave: number } | undefined {
  if (!r) return undefined
  const [a, b] = r.split('|').map((x) => parseFloat(x))
  if (!Number.isFinite(a)) return undefined
  return { enter: a, leave: Number.isFinite(b) ? b : a }
}

// ---------- Render de una línea ----------

export interface RenderContext {
  areas: Map<string, Area>
  /** Acto de la zona actual: si una zona es de otro acto, se antepone "Acto N |". */
  currentAct?: string
  /** Pistas con imagen: "road points to" -> "road_points_to.jpg" */
  hints: Map<string, string>
}

export function buildHintIndex(files: string[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const f of files) map.set(f.replace(/\.(jpg|png)$/i, '').replace(/_/g, ' ').toLowerCase(), f)
  return map
}

const COLOR_NAMES: Record<string, string> = {
  red: '#ff4d4d',
  lime: '#3cff3c',
  aqua: '#3ee6f0',
  yellow: '#ffe14d',
  white: '#ffffff',
}
function cssColor(c: string): string {
  if (/^[0-9a-f]{6}$/i.test(c)) return `#${c}`
  return COLOR_NAMES[c.toLowerCase()] ?? c
}

export const GUIDE_COLORS = {
  area: '#fec076',
  boss: '#ff8111',
  choice: '#ffdb1f',
  quest: COLOR_NAMES.lime,
  special: '#cc99ff',
  text: '#ffffff',
}

export function renderLine(raw: string, ctx: RenderContext): GuideLine {
  const hint = isHint(raw)
  const optional = raw.includes('optional:')
  let step = raw
  for (const p of PREFIXES) step = step.split(`${p} `).join('').split(p).join('')
  step = step.replace(/: /g, ' : ').replace(/\. /g, ' . ').replace(/, /g, ' , ')
  const cut = step.indexOf(' ;')
  if (cut >= 0) step = step.slice(0, cut)
  // Las pistas de varias palabras se unen con "_" para que no se partan.
  for (const key of ctx.hints.keys()) {
    if (key.includes(' ') && step.includes(key)) step = step.split(key).join(key.replace(/ /g, '_'))
  }

  const tokens: string[] = []
  for (const t of step.split(' ')) {
    if (!t) continue
    if (!t.startsWith('(') && t.endsWith(')') && !t.includes('(')) tokens.push(t.slice(0, -1), ')')
    else tokens.push(t)
  }
  if (tokens[0] === ',') tokens.shift()

  const parts: GuidePart[] = []
  let kill = false
  tokens.forEach((part, i) => {
    if (part.startsWith('(lvl:')) return
    const img = /^\(img:([^)]+)\)$/.exec(part)
    if (img) {
      // Como en Exile UI, un icono entre "kill" y el nombre no corta el color del jefe.
      parts.push({ type: 'img', name: img[1].replace(/ /g, '_') })
      return
    }

    let text = part.replace(/[<>]/g, '').replace('arena:', '').replace('(hint)', '')
    if (text.includes('areaid')) {
      const id = text.replace('areaid', '').toLowerCase()
      const area = ctx.areas.get(id)
      let name = area?.name ?? id
      const paren = name.indexOf(' (')
      if (paren > 0) name = name.slice(0, paren)
      const act = actOf(id)
      text = act && ctx.currentAct && act !== ctx.currentAct ? `${actLabel(act)} | ${name}` : name
    }
    text = text.replace(/_/g, ' ').trim()
    const quest = /\(quest:(.*)\)$/.exec(text)
    if (quest) text = text.replace(quest[0], quest[1])

    let color: string
    const prev = tokens[i - 1] ?? ''
    if (/img:(arena|in-out2)/.test(prev) && part !== ',') color = GUIDE_COLORS.special
    else if (part.includes('areaid')) color = GUIDE_COLORS.area
    else if ((kill && !['everything', 'it'].includes(part)) || part.includes('arena:')) color = GUIDE_COLORS.boss
    else if (part.includes('<')) color = GUIDE_COLORS.choice
    else if (part.includes('(quest:')) color = GUIDE_COLORS.quest
    else color = GUIDE_COLORS.text

    const colorTag = /\(color:([^)]+)\)/.exec(text)
    if (colorTag) {
      color = cssColor(colorTag[1])
      text = text.replace(colorTag[0], '')
    }

    let hintFile: string | undefined
    const spaced = part.replace(/_/g, ' ').toLowerCase()
    for (const [key, file] of ctx.hints) {
      if (spaced.includes(key)) {
        hintFile = file
        color = COLOR_NAMES.aqua
        if (/\d$/.test(text)) text = text.slice(0, -1)
      }
    }
    // "<breaking_some_eggs1>" -> sin el número final
    if (part.startsWith('<') && /\d>$/.test(part)) text = text.replace(/\d$/, '')

    kill = part === 'kill'
    if (!text) return
    const space = parts.length > 0 && !/^[,.:)]/.test(text)
    parts.push({ type: 'text', text, color, hint: hintFile, space })
  })

  applyCase(parts)
  return { hint, optional, parts }
}

// ---------- Mayúsculas ----------
// La guía de Exile UI está toda en minúsculas (allí se muestra en mayúsculas).
// Aquí se escribe como una frase: mayúscula al empezar cada paso y nombres propios
// (zonas, jefes, lugares, misiones) en formato título.

const SMALL_WORDS = new Set(['of', 'the', 'and', 'in', 'to', 'a', 'an', 'on', 'at', 'for', 'from', 'or', 'by', 'with'])
const NAME_COLORS = new Set<string>([GUIDE_COLORS.area, GUIDE_COLORS.boss, GUIDE_COLORS.special, GUIDE_COLORS.choice, GUIDE_COLORS.quest])
const cap = (w: string) => w.replace(/^([^\p{L}\d]*)(\p{Ll})/u, (_, pre: string, c: string) => pre + c.toUpperCase())

export function titleCase(text: string): string {
  let first = true
  return text
    .split(' ')
    .map((w) => {
      if (w === '|' || w === '-') { first = true; return w }
      const out = first || !SMALL_WORDS.has(w) ? cap(w) : w
      first = false
      return out
    })
    .join(' ')
}

function applyCase(parts: GuidePart[]) {
  let sentenceStart = true
  for (const p of parts) {
    if (p.type !== 'text') continue
    const t = p.text
    if (t === '||' || t === '.' || t === '-' || t === '+' || t === '|') {
      sentenceStart = true
      continue
    }
    if (p.color && NAME_COLORS.has(p.color.toLowerCase())) p.text = titleCase(t)
    else if (sentenceStart) p.text = cap(t)
    if (/^[\p{L}\d(]/u.test(t)) sentenceStart = false
  }
}
