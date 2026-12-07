// Traductor compartido de los textos propios de la app (el texto fuente está en español). La ventana y el
// proceso principal le ponen su implementación con setTranslator; aquí solo se rellenan los {parámetros}.

export type I18nParams = Record<string, string | number | undefined | null>

export const fillParams = (s: string, p?: I18nParams) => (p ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in p ? String(p[k] ?? '') : m)) : s)

let impl: (s: string, p?: I18nParams) => string = fillParams

/** Texto de la app en el idioma elegido. */
export const tr = (s: string, p?: I18nParams): string => impl(s, p)

export function setTranslator(f: (s: string, p?: I18nParams) => string) {
  impl = f
}

let namer: (name: string) => string = (s) => s

/** Nombre del juego (en inglés en los datos) en el idioma elegido; la ventana le pone el diccionario oficial. */
export const gname = (name: string): string => namer(name)

export function setNamer(f: (name: string) => string) {
  namer = f
}
