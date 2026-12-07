// Proceso aparte (utilityProcess) donde corre el motor de Path of Building. Así un cálculo
// largo o un fallo del motor nunca bloquea ni tumba la app.
import { LuaHost } from './luaHost'
import { tr } from '../../shared/i18n'

interface Req {
  id: number
  type: 'boot' | 'call'
  root?: string
  bridge?: string
  fn?: string
  args?: unknown
}

let host: LuaHost | null = null

// Llamadas que recalculan la build muchas veces y dejan mucha basura: después de responder se
// hace una recolección completa para que la memoria no se quede alta.
const HEAVY = new Set(['whatIf', 'gemInsights', 'uniqueAdvisor', 'runeOptions', 'recommend', 'scoreItems', 'craftData', 'treeGeometry', 'load', 'blank'])
let gcTimer: ReturnType<typeof setTimeout> | null = null
function collectSoon() {
  if (gcTimer) clearTimeout(gcTimer)
  gcTimer = setTimeout(() => {
    gcTimer = null
    try {
      host?.collect()
    } catch {
      /* sin importancia */
    }
  }, 50)
}
const port = process.parentPort

port.on('message', (e) => {
  const m = e.data as Req
  try {
    if (m.type === 'boot') {
      host = new LuaHost(m.root!)
      host.boot(m.bridge!)
      port.postMessage({ id: m.id, ok: true })
    } else {
      if (!host) throw new Error(tr('El motor no está arrancado'))
      port.postMessage({ id: m.id, ok: true, result: host.call(m.fn!, m.args) })
      if (HEAVY.has(m.fn!)) collectSoon()
    }
  } catch (err) {
    port.postMessage({ id: m.id, ok: false, error: err instanceof Error ? err.message : String(err) })
  }
})
