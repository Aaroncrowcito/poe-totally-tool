// Estado de las actualizaciones que el proceso principal comparte con la ventana.

export interface UpdateStatus {
  /** none = estás en la última; available = hay una nueva para descargar (portable);
   *  downloading = bajándola en segundo plano; ready = descargada, se instala al reiniciar. */
  state: 'none' | 'available' | 'downloading' | 'ready'
  current: string
  version?: string
  /** Descarga directa del exe nuevo (portable) o de la release. */
  url?: string
  page?: string
  progress?: number
  portable: boolean
}

/** "0.4.0" > "0.3.10"? (versiones x.y.z; lo que no sea número cuenta como 0) */
export function isNewer(a: string, b: string): boolean {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0)
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return d > 0
  }
  return false
}
