// Lectura y escritura de settings.json sin depender de Electron (se prueba en tests/settingsFile.test.ts).
//
// En Windows, el antivirus u OneDrive pueden tener el archivo abierto un instante. Antes, si la lectura al
// arrancar fallaba, la app seguía con los ajustes por defecto y el siguiente guardado los escribía encima:
// se perdían los atajos, el idioma y todo lo demás. Ahora:
//  - la lectura se reintenta;
//  - cada guardado deja también una copia (settings.json.bak) de la que se tira si el archivo no se puede leer;
//  - un archivo que existe pero no se puede leer se copia aparte antes de escribir nada encima;
//  - los fallos se apuntan en settings.log, al lado de los ajustes.
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const TRIES = 5

function wait(ms: number) {
  const until = Date.now() + ms
  while (Date.now() < until) {
    /* espera corta antes de reintentar */
  }
}

/** Apunta un fallo en settings.log (sin romper nada si tampoco se puede escribir). */
export function logSettingsError(path: string, msg: string, e?: unknown) {
  const detail = e instanceof Error ? `${e.name}: ${e.message}` : e === undefined ? '' : String(e)
  try {
    mkdirSync(dirname(path), { recursive: true })
    appendFileSync(path.replace(/settings\.json$/, 'settings.log'), `${new Date().toISOString()} ${msg} ${detail}\n`, 'utf8')
  } catch {
    /* sin registro */
  }
  console.warn(msg, e ?? '')
}

/** JSON del archivo, reintentando si está bloqueado. undefined si no existe; lanza si existe y no se puede leer. */
function readJson(path: string): unknown {
  let last: unknown
  for (let i = 0; i < TRIES; i++) {
    if (!existsSync(path)) return undefined
    try {
      // El BOM lo puede añadir un editor de texto si alguien abre el archivo a mano.
      return JSON.parse(readFileSync(path, 'utf8').replace(/^﻿/, ''))
    } catch (e) {
      last = e
      wait(60)
    }
  }
  throw last
}

/** Ajustes guardados (sin mezclar con los de por defecto), o undefined si no hay ninguno que se pueda leer. */
export function readSettingsFile(path: string): Record<string, any> | undefined {
  let mainError: unknown
  try {
    const data = readJson(path)
    if (data && typeof data === 'object') return data as Record<string, any>
  } catch (e) {
    mainError = e
    logSettingsError(path, 'No se pudo leer settings.json', e)
  }
  try {
    const bak = readJson(path + '.bak')
    if (bak && typeof bak === 'object') {
      if (mainError !== undefined || existsSync(path)) logSettingsError(path, 'Se recuperan los ajustes de settings.json.bak')
      keepUnreadable(path, mainError)
      return bak as Record<string, any>
    }
  } catch (e) {
    logSettingsError(path, 'No se pudo leer settings.json.bak', e)
  }
  keepUnreadable(path, mainError)
  return undefined
}

/** Copia aparte un settings.json que no se pudo leer, para que el siguiente guardado no lo pierda. */
function keepUnreadable(path: string, error: unknown) {
  if (error === undefined || !existsSync(path)) return
  try {
    copyFileSync(path, path.replace(/\.json$/, `.unreadable-${Date.now()}.json`))
  } catch (e) {
    logSettingsError(path, 'No se pudo copiar el settings.json ilegible', e)
  }
}

/** Escritura atómica (archivo temporal + renombrar) y copia en settings.json.bak.
 *  Si Windows bloquea el renombrado (EPERM/EBUSY), se reintenta y, si sigue fallando, se escribe directamente. */
export function writeSettingsFile(path: string, data: string) {
  mkdirSync(dirname(path), { recursive: true })
  let saved = false
  try {
    writeFileSync(path + '.tmp', data, 'utf8')
    for (let i = 0; ; i++) {
      try {
        renameSync(path + '.tmp', path)
        saved = true
        break
      } catch (e) {
        if (i >= TRIES - 1) throw e
        wait(40)
      }
    }
  } catch (e) {
    logSettingsError(path, 'No se pudo renombrar settings.json; se escribe directamente', e)
    try {
      writeFileSync(path, data, 'utf8')
      saved = true
    } catch (e2) {
      logSettingsError(path, 'No se pudo guardar settings.json', e2)
    }
  }
  try {
    writeFileSync(path + '.bak', data, 'utf8')
  } catch (e) {
    if (!saved) logSettingsError(path, 'Tampoco se pudo guardar settings.json.bak', e)
  }
}
