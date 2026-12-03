# CodecLab Player

Reproductor de música, vídeo y streaming que, mientras suena un archivo, muestra cómo está construido y comprueba si cumple lo que piden YouTube, Spotify o una televisión. Funciona en el navegador, se instala como aplicación y no envía los archivos a ningún servidor.

Práctica de la asignatura **Multimedia**, Grado en Ingeniería Informática, Escuela Superior de Informática de Ciudad Real (UCLM), curso 2026-27. Tema: *Reproductor de contenido audiovisual*.

![Pantalla de bienvenida](docs/img/bienvenida.jpg)

## Índice

- [Funcionalidades](#funcionalidades)
- [Instalación y ejecución](#instalación-y-ejecución)
- [Manual de uso](#manual-de-uso)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Tecnologías y referencias](#tecnologías-y-referencias)
- [Autores](#autores)

## Funcionalidades

| Requisito del enunciado | Cómo lo cubre la aplicación |
|---|---|
| Visualización y reproducción | Biblioteca de música y vídeo; carátula y etiquetas del archivo; letra sincronizada (.lrc); subtítulos (.srt, .vtt); aleatorio, repetir, velocidad, imagen en imagen y pantalla completa |
| Interacción con el usuario | Arrastrar y soltar, atajos de teclado, ecualizador de 5 bandas, saltar a una línea de la letra o a un punto de la radiografía, comparador A/B |
| Interacción con otros sistemas | Media Session API: carátula y controles en el sistema operativo, teclas multimedia del teclado y de los auriculares, pantalla de bloqueo del móvil |
| Comunicación | Streaming adaptativo HLS con gráfica de ancho de banda y cambio de calidad |
| Descarga y actualización | Copias sin conexión en IndexedDB, descarga de archivos, aplicación instalable (PWA) que avisa cuando hay una versión nueva |
| Compresión | «Guardar sin conexión» en tres calidades con PSNR y SSIM; banco de pruebas de códecs (H.264, MPEG-4 Part 2, VP8, Motion JPEG) con curva tasa-distorsión |

Además:

- **Radiografía del archivo.** En vídeo: tipos de fotograma I, P y B, estructura del GOP, bitrate a lo largo del tiempo y cortes de escena. En audio: forma de onda, dinámica, saturación, correlación estéreo y frecuencia de corte del espectro.
- **Medidores de audio:** espectrograma, onda RGB, picos y sonoridad (LUFS, ITU-R BS.1770), estereómetro, espectro con modelo psicoacústico y osciloscopio.
- **Monitores de vídeo:** forma de onda de luminancia, vectorscopio, histograma y cebra.
- **Control de calidad de entrega:** compara el archivo con las especificaciones de televisión (EBU R128 y R103), YouTube o Spotify, explica cada fallo, corrige la sonoridad y genera un informe.

## Instalación y ejecución

Requisitos: [Node.js](https://nodejs.org) 20 o superior y un navegador basado en Chromium (Chrome o Edge) o Firefox actualizado.

```bash
git clone https://github.com/edumtn/Codeclab-MediaPlayer.git
cd Codeclab-MediaPlayer
npm install
npm run dev
```

La aplicación se abre en http://localhost:5173.

Para probar la versión final, con instalación y modo sin conexión:

```bash
npm run build
npm run preview
```

Esta versión se abre en http://localhost:4173.

> **Windows:** si PowerShell bloquea `npm` por la directiva de ejecución, usad `npm.cmd` en su lugar (`npm.cmd install`, `npm.cmd run dev`).

La primera vez que se usa una función de compresión o de análisis, el navegador descarga el núcleo de ffmpeg.wasm (unos 30 MB). Después queda en caché y funciona sin conexión.

## Manual de uso

### Primeros pasos

Al abrir la aplicación con la biblioteca vacía aparece la pantalla de bienvenida. Desde ahí se puede:

- pulsar **Abrir archivos** y elegir canciones, vídeos, subtítulos o letras;
- arrastrarlos a la zona de la derecha;
- pulsar **Probar con una canción y un vídeo** para cargar los ejemplos incluidos.

Si se abre un `.srt`, `.vtt` o `.lrc` junto con un archivo del mismo nombre, se asocian solos. Con el primer archivo aparece la lista de **Primeros pasos**, que se va marcando al usar cada función.

### Reproductor

![Reproductor con una canción](docs/img/reproductor.jpg)

- **Biblioteca** (derecha): filtra por música, vídeos o streams. Pulsa un elemento para reproducirlo o la ✕ para quitarlo; el aviso que aparece permite deshacerlo.
- **Escenario:** en música muestra la carátula y la letra (pulsa una línea para saltar a ella); en vídeo, la imagen con subtítulos. Sobre la barra de progreso se dibuja la forma de onda o el bitrate.
- **Añadir subtítulos o letra:** asocia un archivo de texto a lo que suena.
- **Guardar sin conexión:** elige una calidad (Alta, Media o Ahorro de datos). La aplicación convierte el archivo, indica cuánto ocupa y cuánta calidad se pierde, y lo deja disponible aunque no haya red.
- **Medidores de audio y monitores de vídeo:** cada módulo se activa o desactiva con los botones de su cabecera.
- **Herramientas:**
  - *Radiografía*: pulsa en la gráfica o en un momento destacado para saltar a ese punto.
  - *Ecualizador*: cinco bandas y ajustes predefinidos.
  - *Control de calidad*: elige el destino (televisión, YouTube o música en streaming). Si la sonoridad no es correcta, **Corregir la sonoridad** crea una copia ajustada.
  - *Información técnica*: contenedor, códecs, resolución, fotogramas perdidos y paleta de la carátula.

### Streaming

Escribe o elige la dirección de una lista `.m3u8` y pulsa **Reproducir stream**. La gráfica compara el ancho de banda estimado con el bitrate de la calidad elegida. Para ver el cambio de calidad, limita la red desde las herramientas de desarrollo del navegador (Network → Fast 4G o 3G).

### Avanzado

Elige un vídeo (o **Usar el vídeo de ejemplo**), el códec, el CRF, la resolución y los segundos, y pulsa **Comprimir y medir**. **Generar curva** repite la compresión con CRF 18, 23, 28, 33 y 38. El comparador A/B permite mover la cortinilla, ampliar ×2 o ×4 y ver la diferencia entre original y comprimido.

### Atajos de teclado

| Tecla | Acción |
|---|---|
| Espacio | Reproducir o pausar |
| ← → | Retroceder o avanzar 5 s |
| ↑ ↓ | Subir o bajar el volumen |
| N / P | Siguiente o anterior |
| F | Pantalla completa |
| M | Silenciar |
| C | Activar o desactivar subtítulos |

El botón **?** de la cabecera muestra esta lista y vuelve a abrir los primeros pasos.

### Instalar la aplicación

En Chrome o Edge aparece el botón **Instalar app** en la cabecera (en la versión de `npm run build`). Instalada, se abre en su propia ventana y funciona sin conexión.

## Estructura del proyecto

```
index.html               estructura de la interfaz
public/                  icono y archivos de ejemplo
src/
  main.js                punto de entrada
  ui.js                  utilidades compartidas (formatos, avisos, iconos)
  onboarding.js          bienvenida, ejemplos, primeros pasos y ayuda
  pwa.js                 service worker e instalación
  style.css              estilos
  player/                reproductor, biblioteca, vista de música, guardado
                         sin conexión, radiografía, control de calidad
  media/                 metadatos, subtítulos y letras, paleta de color
  analysis/              análisis de audio y de vídeo
  audio/                 grafo de Web Audio y medida de sonoridad
  viz/                   ecualizador, medidores y monitores de vídeo
  qc/                    perfiles de entrega
  stream/                streaming HLS
  lab/                   ffmpeg.wasm, banco de pruebas, comparador y curva
docs/                    decisiones de diseño e imágenes
```

Las decisiones técnicas y su justificación están en [docs/DECISIONES.md](docs/DECISIONES.md). La forma de trabajar con el repositorio está en [CONTRIBUTING.md](CONTRIBUTING.md).

## Tecnologías y referencias

- [Vite](https://vite.dev) y JavaScript (módulos ES), sin framework.
- [ffmpeg.wasm](https://ffmpegwasm.netlify.app/): FFmpeg compilado a WebAssembly.
- [hls.js](https://github.com/video-dev/hls.js): reproducción HLS sobre Media Source Extensions.
- [music-metadata](https://github.com/Borewit/music-metadata): etiquetas y carátulas.
- [idb-keyval](https://github.com/jakearchibald/idb-keyval): almacenamiento en IndexedDB.
- [vite-plugin-pwa](https://vite-pwa-org.netlify.app/): service worker y manifiesto.
- [IBM Plex Sans](https://fontsource.org/fonts/ibm-plex-sans) (Fontsource): tipografía incluida en el paquete.
- APIs del navegador: Web Audio API, AudioWorklet, Media Session API, IndexedDB y Cache Storage.
- Normas: [ITU-R BS.1770](https://www.itu.int/rec/R-REC-BS.1770), [EBU R 128](https://tech.ebu.ch/publications/r128), [EBU R 103](https://tech.ebu.ch/publications/r103), [YouTube: recommended upload encoding settings](https://support.google.com/youtube/answer/1722171), [Spotify: loudness normalization](https://support.spotify.com/artists/article/loudness-normalization/), [W3C Media Session](https://www.w3.org/TR/mediasession/).

## Autores

- Eduardo Martín Muñoz
- [Nombre del compañero]
