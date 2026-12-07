/// <reference types="vite/client" />

declare module 'vue' {
  interface ComponentCustomProperties {
    $t: typeof import('./i18n').t
    $gn: typeof import('./i18n').gn
    $gm: typeof import('./i18n').gm
    $gc: typeof import('./i18n').gc
  }
}
export {}
