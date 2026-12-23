// Entrada de teclado hacia el juego. Cada atajo hace una sola acción, como si la hiciera
// el jugador a mano: copiar el texto de un objeto, escribir en la búsqueda del stash o
// mandar un comando de chat (p. ej. /hideout). Nunca varias acciones de juego seguidas.

import { clipboard } from 'electron'
import { uIOhook, UiohookKey } from 'uiohook-napi'
import { looksLikeItem } from '../shared/itemParser'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Pide al juego el texto avanzado del objeto bajo el cursor (Ctrl+Alt+C),
 * lo lee del portapapeles y deja el portapapeles como estaba.
 */
export async function copyItemUnderCursor(timeoutMs = 700): Promise<string | null> {
  const previous = await clipboard.readText()
  await clipboard.writeText('')
  uIOhook.keyTap(UiohookKey.C, [UiohookKey.Ctrl, UiohookKey.Alt])

  const started = Date.now()
  let text = ''
  while (Date.now() - started < timeoutMs) {
    await sleep(30)
    text = await clipboard.readText()
    if (text && looksLikeItem(text)) break
  }
  // Restaurar lo que el usuario tenía copiado.
  setTimeout(() => clipboard.writeText(previous), 100)
  return text && looksLikeItem(text) ? text : null
}

/** Escribe un texto en la búsqueda del stash/vendedor abierto (Ctrl+F, pegar, Enter). */
export async function pasteIntoStashSearch(text: string) {
  const previous = await clipboard.readText()
  await clipboard.writeText(text)
  uIOhook.keyTap(UiohookKey.F, [UiohookKey.Ctrl])
  await sleep(40)
  uIOhook.keyTap(UiohookKey.A, [UiohookKey.Ctrl])
  uIOhook.keyTap(UiohookKey.V, [UiohookKey.Ctrl])
  await sleep(20)
  uIOhook.keyTap(UiohookKey.Enter)
  setTimeout(() => clipboard.writeText(previous), 300)
}

/** Teclas modificadoras que el usuario puede tener aún pulsadas por el atajo (Ctrl+F5, Shift+F5...). */
const MODIFIERS = [UiohookKey.Ctrl, UiohookKey.CtrlRight, UiohookKey.Shift, UiohookKey.ShiftRight, UiohookKey.Alt, UiohookKey.AltRight]

/**
 * Manda una línea al chat del juego (Enter, pegar, Enter), p. ej. "/hideout".
 * Es un único comando por pulsación, igual que escribirlo a mano.
 */
export async function sendChatCommand(line: string) {
  if (!line) return
  // Si el atajo lleva Ctrl/Shift/Alt, soltarlos: si no, el Enter sería Ctrl+Enter o Shift+Enter.
  for (const k of MODIFIERS) uIOhook.keyToggle(k, 'up')
  const previous = await clipboard.readText()
  await clipboard.writeText(line)
  uIOhook.keyTap(UiohookKey.Enter)
  await sleep(50)
  // Borrar lo que hubiera a medio escribir en el chat antes de pegar.
  uIOhook.keyTap(UiohookKey.A, [UiohookKey.Ctrl])
  uIOhook.keyTap(UiohookKey.V, [UiohookKey.Ctrl])
  await sleep(30)
  uIOhook.keyTap(UiohookKey.Enter)
  setTimeout(() => clipboard.writeText(previous), 300)
}
