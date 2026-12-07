// Entrada de teclado hacia el juego. Solo acciones de cliente (copiar texto,
// escribir en la búsqueda del stash): nunca acciones que lleguen al servidor.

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
