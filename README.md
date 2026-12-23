# PoE Totally Tool

<p align="center"><img src="docs/logo.png" alt="PoE Totally Tool" width="480"></p>

Overlay **libre, gratuito y open source** para **Path of Exile** y **Path of Exile 2**. Sin cuenta, sin login y sin telemetría.

Al abrirla eliges el juego (se puede cambiar desde la barra superior). Cada juego guarda su propia liga,
regex y progreso. Algunos módulos solo existen en un juego (ver tabla).

> No está afiliado ni respaldado por Grinding Gear Games.

## Descargar

**[⬇ Descargar la última versión](https://github.com/Aaroncrowcito/poe-totally-tool/releases/latest)** (Windows 10/11)

En esa página, en **Assets**, baja **solo uno** de estos dos archivos:

| Archivo | Para quién |
|---|---|
| `PoE-Totally-Tool-Setup-<versión>.exe` | **Recomendado.** Instalador: crea el acceso directo y la app se actualiza sola. |
| `PoE-Totally-Tool-<versión>-portable.exe` | Sin instalar: un solo `.exe` que se abre con doble clic. Avisa de las versiones nuevas, pero se bajan a mano. |

El resto de archivos (`.blockmap`, `latest.yml`, `Source code`) no hacen falta: son para el actualizador y el código fuente.

**Aviso de Windows:** la app no está firmada, así que al abrirla Windows puede mostrar "Windows protegió su PC".
Pulsa **Más información → Ejecutar de todas formas**.

**Antes de jugar:** pon el juego en **ventana sin bordes** (en pantalla completa exclusiva el overlay no se ve).
Al cerrar la ventana principal, la app sigue en la bandeja del sistema con el overlay activo. Para salir: clic derecho en el icono → Salir.

## Módulos

| Módulo | Atajo por defecto | Qué hace |
|---|---|---|
| Precios | `Ctrl+D` | Copia el objeto bajo el cursor (Ctrl+Alt+C) y busca en la API oficial de trade (trade2 en PoE2). Busca por valor: resistencias, vida y atributos sumados, DPS y defensas al 20 % de calidad, solo compra instantánea. Precio sugerido con barra de precios, y comparación línea a línea con cada anuncio. Filtro de rareza (normal, mágico, raro, único), aviso de anuncios sospechosos, nivel de confianza, últimos precios y qué haría cada runa o catalizador. Si salen muy pocos parecidos, quita los filtros menos importantes y te dice cuáles. La moneda usa el mercado de intercambio. |
| Economía (solo PoE2) | — | Precios de poe.ninja de todas las categorías (moneda, fragmentos, omens, esencias, runas, gemas, únicos, tablillas…) con gráfica de 7 días, variación, volumen y cambio más usado. |
| Balance (solo PoE2) | — | Valor de lo que tienes en pestañas públicas (precio de 1 mirror para no venderlo): poe.ninja para la moneda y objetos parecidos de otros jugadores en trade para el resto. Totales por pestaña, historial y ganancia por hora. |
| Leveo (solo PoE2 por ahora) | `F2`, `Ctrl+F1`/`Ctrl+F2` | Guía de campaña con iconos, colores y pistas con imagen, en una caja compacta encima del juego. Avanza sola leyendo el ID de zona de `Client.txt`. Muestra el nivel recomendado por zona, timers por acto y modos de inicio de liga y pasos opcionales. Importa guías en formato Exile UI. Con una build importada en Builds, dice qué gema tallar con la próxima Uncut Gem de cada tipo (habilidad, soporte, espíritu). Cronómetro de speedrun opcional con splits por zona y jefe, solo jefes o por acto, contra tu mejor run y tus mejores segmentos, y modo streamer (Esc en el juego para el cronómetro). |
| Layouts (solo PoE2 por ahora) | `F3` | Esquemas de las variantes de cada zona para orientarte con el minimapa. |
| Builds / Path of Building (solo PoE2) | `Ctrl+Shift+B`, `Ctrl+Shift+D` | Importa la build de la guía y la de tu personaje (código de PoB o enlace de pobb.in, poe.ninja, maxroll, poe2db…) o empieza una desde cero. La pestaña Build la enseña entera y editable: stats agrupadas con barras (reservas, resistencias hasta el máximo, atributos), diagnóstico con lo que falla y cómo arreglarlo (resistencias, espíritu, atributos, vida, puntos sin gastar…, con un botón que busca en el trade objetos que lo arreglen), árbol de pasivas editable con vista previa de lo que da cada nodo y filtros (notables, piedras angulares, ascendencia…), gemas (DPS de cada grupo, lo que aporta cada soporte, presets 20/20), equipo (pegar o editar objetos viendo antes cuánto cambian, banco de crafteo de raros por tier, mejores únicos para cada hueco y runas o núcleos de alma ordenados por lo que aportan), cálculos (daño por tipo, de dónde sale cada stat, defensa, curvas de nivel y escenarios «¿y si…?»), configuración y notas. Selector de habilidad principal y de set de armas, tarjeta para compartir (imagen, Markdown o código) y deshacer y rehacer con Ctrl+Z / Ctrl+Y. También compara guía y personaje y prueba objetos copiados del juego. Usa el motor oficial de Path of Building PoE2, que se descarga la primera vez. |
| Crafteo (solo PoE2) | — | Simulador de crafteo: eliges base y nivel de objeto y aplicas orbes (normales, mayores y perfectos), omens, esencias, fractura y desecración con los mods y tiers reales. Muestra la probabilidad de cada mod y de acertar los que buscas, y prueba el resultado en tu build con PoB. Importa tu objeto pegándolo desde el juego y calcula la mejor forma de conseguir los mods que quieres. |
| Regex | `Ctrl+Shift+R` | Generador de regex para el stash y presets con atajo propio que se pegan en la búsqueda. |
| Comandos de chat | `F5` | `F5` escribe `/hideout` en el chat y lo envía. En Ajustes puedes añadir los comandos que quieras con su tecla (por ejemplo `/exit` para volver a la selección de personaje). Un comando por pulsación, como si lo escribieras tú. |
| Overlay | `Shift+Space` | Muestra u oculta el panel. Se cierra con `Esc` o con un clic fuera del panel. |

Los atajos se cambian en **Ajustes** y solo están activos con el juego en primer plano.

## Desarrollo

Hace falta Windows 10/11 y Node.js 20 o superior.

```powershell
npm install
node node_modules/electron/install.js   # solo si npm bloqueó el script de instalación de Electron
npm run dev                             # overlay + recarga en caliente
npx electron . --standalone             # (tras npm run build) abre también la ventana de escritorio
npm test                                # tests del parser, trade, log, leveo, regex, PoB y crafteo
npm run dist                            # instalador .exe en dist/
```

### Publicar una versión

`npm run dist` genera en `dist/` el instalador (`PoE-Totally-Tool-Setup-<versión>.exe`) y la portable
(`PoE-Totally-Tool-<versión>-portable.exe`). Cada release de GitHub debe llevar el instalador, su `.blockmap`,
`latest.yml` y la portable: la versión instalada se actualiza sola con ellos y la portable avisa y baja el exe nuevo.

## Arquitectura

```
src/
  shared/      lógica pura y testeada: games (PoE1/PoE2), itemParser, trade, priceCheck, economy, buildDiagnostics, clientLog, leveling, regex, settings
  main/        Electron: overlay (electron-overlay-window), atajos, Client.txt, cliente trade con límites
    pob/       motor de Path of Building: descarga (engine), proceso aparte (pobProcess + luaHost con koffi) y puente Lua
  preload/     API segura expuesta al renderer (window.poe2)
  renderer/    Vue 3: App.vue (registro de módulos) + panels/
tests/         vitest
```

Para añadir una herramienta: crea un panel en `src/renderer/src/panels/`, añádelo a `src/renderer/src/modules.ts` (con `feature` si solo existe en un juego) y, si necesita atajo, añádelo a `hotkeys` en `src/shared/settings.ts` y a `syncShortcuts()` en `src/main/index.ts`.

### Motor de Path of Building

El módulo de builds no reimplementa los cálculos: ejecuta el código de
[Path of Building Community PoE2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2) (licencia MIT) sin ventana
(`HeadlessWrapper.lua`), con la `lua51.dll` (LuaJIT) del propio PoB cargada mediante [koffi](https://koffi.dev) en un proceso
aparte. La primera vez se descarga la última versión publicada usando su `manifest.xml` (solo lógica y datos, unos 48 MB, sin
imágenes) en la carpeta de datos de la app (`pob-engine/`), y se busca una versión nueva como mucho cada 12 horas.
`src/main/pob/bridge.lua` es el puente: carga builds, resume stats, equipo, gemas y árbol, y prueba objetos en cada hueco con
la misma lista de stats que muestra PoB. También edita la build cargada (`api.edit`: asignar o quitar nodos, gemas, objetos,
nivel, ascendencia y configuración) y devuelve el XML nuevo, que la app guarda; `api.nodePreview` calcula lo que da un nodo
como el tooltip del árbol de PoB. El diagnóstico (`src/shared/buildDiagnostics.ts`) son reglas sobre esos números y los avisos
de la barra de PoB; la idea de tener un apartado de diagnóstico viene de [WebPoB](https://github.com/zhnpeng/WebPoB) (MIT).

En "Guía vs tú" se ven los dos equipos con la imagen de cada objeto (tooltip con sus mods al pasar el ratón) y los dos
árboles de pasivas, lado a lado o superpuestos, dibujados en SVG con la geometría que da PoB. Las imágenes de los objetos
(`src/renderer/public/items/`, ~7 MB en WebP) salen de los archivos del juego con `node scripts/gen-item-art.mjs`
(necesita la ruta de PoE2 y Python con Pillow); el arte es propiedad de Grinding Gear Games. Las ilustraciones de clases y
ascendencias (`src/renderer/public/classes/`) salen igual con `node scripts/gen-class-art.mjs`.

**Gemas en el leveo.** El panel de Leveo lee las gemas de la build (la de la guía o la tuya) con PoB, por skill set (las guías
suelen traer uno por etapa), y las ordena: sets en su orden, grupo principal primero y la habilidad antes que sus soportes. Cada
gema tiene un tier y solo se talla con una Uncut Gem de ese tipo de nivel igual o mayor. La caja de leveo encima del juego enseña
la próxima de cada tipo (clic = ya la tengo) y en el panel puedes escribir el nivel de la Uncut que te ha caído para saber cuál
tallar con ella. Las gemas de tier 0 (linaje, de objetos) se listan aparte porque no salen de Uncut Gems.

"Qué comprar" usa el mismo método que el botón "Trade for these items" de PoB: pone en cada hueco un objeto vacío de la misma
base, prueba cada mod que puede salir ahí (valor medio de su rango, `Data/QueryMods.lua`) y mide cuánto sube el KPI elegido
(DPS, EHP, resistencias, vida, ES, golpe máximo o mitad daño/mitad EHP). Como la API de trade no permite búsquedas ponderadas
sin iniciar sesión, la búsqueda pide los objetos con los mods que marques como obligatorios (con valor mínimo opcional) y al
menos 2 de los 8 que más aportan, dentro del presupuesto elegido (en exaltadas equivalentes o en una moneda concreta). Con
presupuesto se traen los 20 que más se acercan a él; sin él, los 20 más baratos. PoB evalúa cada uno en tu build y se ordenan
por mejora (a igual mejora, el más barato).

### Simulador de crafteo

Antes de hacerlo se revisaron las herramientas que ya existen: [Craft of Exile](https://www.craftofexile.com) (la referencia,
con pesos medidos por su comunidad, pero de código cerrado), [POE2_HTC](https://github.com/Dboire9/POE2_HTC) (AGPL, Monte Carlo con
datos de poe2db), [pyoe2-craftpath](https://docs.rs/crate/pyoe2-craftpath) (MIT, busca rutas de crafteo con los pesos de Craft of
Exile) y la ventana de crafteo de Path of Building. Este simulador no copia datos de ninguna: los mods, tiers, bases, esencias y mods
profanados salen del motor de PoB que ya usa la app (`api.craftData` en `bridge.lua`), y las reglas de cada orbe y omen siguen
las descripciones del juego (`src/shared/craft.ts`, con tests en `tests/craft.test.ts`).

**Tu objeto y la mejor forma de conseguirlo.** "Pegar mi objeto" lee el texto copiado del juego (mejor con Ctrl+Alt+C, que trae
prefijo/sufijo y tier) y reconoce cada mod comparándolo con los que pueden salir en esa base. Después marcas qué mods quieres añadir
(con tier mínimo opcional) y cuáles de los que tiene quieres conservar, y "Calcular la mejor forma" simula 300 veces cada estrategia
con el mismo motor: sin omens, con omens de exaltar, con orbes mayores/perfectos, con Caos + Omen of Whittling, con omens de anular y
con esencias. Un intento acaba al conseguirlo o al perder un mod que ya tenías. Para cada estrategia muestra la probabilidad de
éxito, el gasto medio, el coste por objeto conseguido con los precios de [poe.ninja](https://poe.ninja/poe2/economy) (en exaltadas),
los pasos de la receta y el siguiente paso a dar, que se puede hacer en el simulador. Marca la más barata y la más segura.

Limitaciones: GGG no publica los pesos de aparición (en los archivos del juego todos valen 1), así que **todos los mods posibles
tienen la misma probabilidad** y los porcentajes son orientativos. El Orbe Vaal está simplificado. Los mods del Árbol Génesis
(mecánica de liga) se pueden incluir con una casilla. Los iconos de orbes, omens y esencias salen de los archivos del juego con
`node scripts/gen-item-art.mjs`.

## Reglas de GGG que respeta

- No lee ni modifica la memoria del juego.
- Como máximo una acción por pulsación, y nunca acciones de servidor: solo copia texto o escribe en la búsqueda del stash.
- Todas las peticiones a la API pasan por una cola que respeta `X-Rate-Limit-*` y `Retry-After`.

## Créditos

La guía de leveo de PoE2, los iconos, las pistas y los layouts de zonas vienen de
[Exile UI](https://github.com/Lailloken/Exile-UI) (© 2022 Lailloken, licencia MIT). La guía deriva de la
[guía de campaña de u/xebtria](https://www.reddit.com/r/PathOfExile2/comments/1hy70wg/poe2_campaign_walkthrough_guide/).
Ver `src/shared/data/exile-ui/LICENSE-exile-ui.md`. La fuente Fontin es de Jos Buivenga ([exljbris](http://www.exljbris.com)), gratuita bajo su licencia de fuentes libres, y es la que usa el juego. El adorno dorado y los iconos de las herramientas (en `src/renderer/src/assets/`) son de GGG: el adorno viene de su web oficial (pathofexile.com), los iconos de objetos de su CDN y los de interfaz de los archivos del juego, como en otras herramientas de la comunidad. Cinzel (títulos) y las alternativas Alegreya Sans y Crimson Pro tienen licencia SIL Open Font License y vienen de Fontsource. Iconos de Lucide (ISC). Los logos y la portada de Path of Exile y Path of Exile 2 (`src/renderer/public/covers/`) son marcas de Grinding Gear Games (PoE2: portada de Steam; PoE1: montaje con el arte oficial de la liga Covens of Umbra) y solo se usan para identificar cada juego. Los fondos de los temas (`src/renderer/public/themes/`) son arte oficial de GGG. Para actualizar los datos de Exile UI:

```powershell
node scripts/import-exile-ui.mjs <carpeta con una copia de Exile-UI> <commit>
```
