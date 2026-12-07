// El idioma va primero: otros módulos crean textos al cargarse.
import { gc, gm, gn, t } from './i18n'
import { createApp } from 'vue'
import App from './App.vue'
import '@fontsource/alegreya-sans/400.css'
import '@fontsource/alegreya-sans/500.css'
import '@fontsource/alegreya-sans/700.css'
import '@fontsource/crimson-pro/400.css'
import '@fontsource/crimson-pro/600.css'
import '@fontsource/cinzel/600.css'
import '@fontsource/cinzel/700.css'
import '@fontsource/cinzel/900.css'
import './style.css'

const app = createApp(App)
// Traducciones disponibles en todas las plantillas: $t (textos de la app), $gn / $gm / $gc (texto oficial del juego).
app.config.globalProperties.$t = t
app.config.globalProperties.$gn = gn
app.config.globalProperties.$gm = gm
app.config.globalProperties.$gc = gc
app.mount('#app')
