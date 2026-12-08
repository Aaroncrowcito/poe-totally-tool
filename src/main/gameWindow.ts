// ¿La ventana en primer plano es de verdad el juego?
// La librería del overlay reconoce el juego solo por el título ("Path of Exile 2"), y hay otras ventanas que se
// llaman igual: por ejemplo, Propiedades del juego en Steam. Aquí se mira además la clase de la ventana y el .exe
// que la ha creado. Solo lee datos de la ventana (no la memoria del juego).
import koffi from 'koffi'

/** Clase de la ventana del juego (PoE1 y PoE2). */
const GAME_CLASS = 'POEWindowClass'
/** Ejecutables del juego: PathOfExile.exe, PathOfExile_x64.exe, PathOfExileSteam.exe, PathOfExile_x64Steam.exe… */
const GAME_EXE = /^pathofexile[\w-]*\.exe$/i

const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000

interface Win32 {
  GetForegroundWindow: () => unknown
  GetClassNameW: (hwnd: unknown, buf: Buffer, max: number) => number
  GetWindowThreadProcessId: (hwnd: unknown, pid: Uint32Array) => number
  OpenProcess: (access: number, inherit: boolean, pid: number) => unknown
  QueryFullProcessImageNameW: (h: unknown, flags: number, buf: Buffer, size: Uint32Array) => boolean
  CloseHandle: (h: unknown) => boolean
}

let api: Win32 | null | undefined
function win32(): Win32 | null {
  if (api !== undefined) return api
  try {
    if (process.platform !== 'win32') return (api = null)
    const user32 = koffi.load('user32.dll')
    const kernel32 = koffi.load('kernel32.dll')
    api = {
      GetForegroundWindow: user32.func('void* __stdcall GetForegroundWindow()'),
      GetClassNameW: user32.func('int __stdcall GetClassNameW(void* hWnd, _Out_ uint8_t* buf, int max)'),
      GetWindowThreadProcessId: user32.func('uint32_t __stdcall GetWindowThreadProcessId(void* hWnd, _Out_ uint32_t* pid)'),
      OpenProcess: kernel32.func('void* __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)'),
      QueryFullProcessImageNameW: kernel32.func('bool __stdcall QueryFullProcessImageNameW(void* h, uint32_t flags, _Out_ uint8_t* buf, _Inout_ uint32_t* size)'),
      CloseHandle: kernel32.func('bool __stdcall CloseHandle(void* h)'),
    }
  } catch {
    api = null
  }
  return api
}

const utf16 = (buf: Buffer, chars: number) => buf.subarray(0, chars * 2).toString('utf16le')

/** Clase y ejecutable de la ventana en primer plano (null si no se puede saber). */
export function foregroundWindowInfo(): { className: string; exe: string } | null {
  const w = win32()
  if (!w) return null
  try {
    const hwnd = w.GetForegroundWindow()
    if (!hwnd) return null
    const cls = Buffer.alloc(512)
    const className = utf16(cls, w.GetClassNameW(hwnd, cls, 256))
    const pid = new Uint32Array(1)
    w.GetWindowThreadProcessId(hwnd, pid)
    let exe = ''
    const h = pid[0] ? w.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid[0]) : null
    if (h) {
      const buf = Buffer.alloc(2048)
      const size = new Uint32Array([1024])
      if (w.QueryFullProcessImageNameW(h, 0, buf, size)) exe = utf16(buf, size[0]).split('\\').pop() ?? ''
      w.CloseHandle(h)
    }
    return { className, exe }
  } catch {
    return null
  }
}

/** true si la ventana en primer plano es el juego. Si no se puede comprobar, se da por buena (como antes). */
export function foregroundIsGame(): boolean {
  const info = foregroundWindowInfo()
  if (!info) return true
  return isGameWindow(info.className, info.exe)
}

export function isGameWindow(className: string, exe: string): boolean {
  return className === GAME_CLASS || GAME_EXE.test(exe)
}
