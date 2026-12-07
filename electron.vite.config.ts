import { defineConfig } from 'electron-vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'node:path'

export default defineConfig({
  main: {
    build: {
      externalizeDeps: true,
      rollupOptions: {
        external: ['electron-overlay-window', 'uiohook-napi', 'koffi'],
        // El motor de Path of Building corre en un proceso aparte.
        input: { index: resolve(__dirname, 'src/main/index.ts'), pobProcess: resolve(__dirname, 'src/main/pob/pobProcess.ts') },
      },
    },
  },
  preload: {
    build: { externalizeDeps: true },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    build: {
      rollupOptions: { input: resolve(__dirname, 'src/renderer/index.html') },
    },
    plugins: [vue()],
  },
})
