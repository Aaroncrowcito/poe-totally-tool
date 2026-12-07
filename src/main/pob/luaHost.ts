// Ejecuta el motor de Path of Building (Lua) dentro de este proceso usando la
// lua51.dll (LuaJIT) que trae el propio PoB. Sin dependencias de Electron: se usa
// desde el proceso aparte (pobProcess.ts) y desde los tests.
import path from 'node:path'
import koffi from 'koffi'

const LUA_GLOBALSINDEX = -10002

export class LuaHost {
  private L: unknown
  private fn: {
    loadstring: (L: unknown, s: string) => number
    pcall: (L: unknown, a: number, r: number, e: number) => number
    tolstring: (L: unknown, i: number, len: null) => string | null
    settop: (L: unknown, i: number) => void
    pushlstring: (L: unknown, s: string, len: number) => void
    setfield: (L: unknown, i: number, k: string) => void
  }

  /** root: carpeta del motor (con src/ y runtime/). */
  readonly root: string
  constructor(root: string) {
    this.root = root
    const rt = path.join(root, 'runtime')
    // lua-utf8.dll y otras dependencias se cargan desde runtime/.
    process.env.PATH = rt + path.delimiter + (process.env.PATH ?? '')
    const lib = koffi.load(path.join(rt, 'lua51.dll'))
    const newstate = lib.func('void* luaL_newstate()')
    const openlibs = lib.func('void luaL_openlibs(void* L)')
    this.fn = {
      loadstring: lib.func('int luaL_loadstring(void* L, const char* s)'),
      pcall: lib.func('int lua_pcall(void* L, int nargs, int nres, int errf)'),
      tolstring: lib.func('const char* lua_tolstring(void* L, int idx, void* len)'),
      settop: lib.func('void lua_settop(void* L, int idx)'),
      pushlstring: lib.func('void lua_pushlstring(void* L, const char* s, size_t len)'),
      setfield: lib.func('void lua_setfield(void* L, int idx, const char* k)'),
    }
    this.L = newstate()
    openlibs(this.L)
  }

  /** Ejecuta código Lua y devuelve el primer valor como texto. */
  run(code: string): string | null {
    const { L, fn } = this
    fn.settop(L, 0)
    if (fn.loadstring(L, code) !== 0 || fn.pcall(L, 0, 1, 0) !== 0) {
      const err = fn.tolstring(L, -1, null)
      fn.settop(L, 0)
      throw new Error(err ?? 'Error de Lua')
    }
    const out = fn.tolstring(L, -1, null)
    fn.settop(L, 0)
    return out
  }

  setGlobal(name: string, value: string) {
    this.fn.pushlstring(this.L, value, Buffer.byteLength(value, 'utf8'))
    this.fn.setfield(this.L, LUA_GLOBALSINDEX, name)
  }

  /** Arranca PoB sin ventana y carga el puente. Tarda unos segundos. */
  boot(bridge: string) {
    const rt = path.join(this.root, 'runtime').split(path.sep).join('/')
    process.chdir(path.join(this.root, 'src'))
    this.run(`package.path = "${rt}/lua/?.lua;${rt}/lua/?/init.lua;" .. package.path
      package.cpath = "${rt}/?.dll;" .. package.cpath
      arg = {}`)
    this.run('dofile("HeadlessWrapper.lua")')
    // Recolector de basura más activo. PoB pone "setpause 400" (espera a que el montón se multiplique
    // por 4 antes de limpiar) y, con la basura que deja cada cálculo, el proceso llegaba a ~800 MB.
    this.run('collectgarbage("setpause", 150) collectgarbage("setstepmul", 400)')
    this.run('if not build then error("PoB no arrancó") end')
    this.setGlobal('__companion_bridge', bridge)
    this.run('assert(loadstring(__companion_bridge, "bridge"))()')
    this.collect()
  }

  /** Recolección completa (tarda ~0,1-0,2 s). */
  collect() {
    this.run('collectgarbage("collect")')
  }

  call<T = unknown>(fn: string, args: unknown = {}): T {
    this.setGlobal('__companion_in', JSON.stringify({ fn, args }))
    const res = JSON.parse(this.run('return companion_dispatch()') ?? '{}')
    if (!res.ok) throw new Error(res.error ?? 'Error de PoB')
    return res.result as T
  }
}
