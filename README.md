# CodecLab Player

[![CI](https://github.com/edumtn/Codeclab-MediaPlayer/actions/workflows/ci.yml/badge.svg)](https://github.com/edumtn/Codeclab-MediaPlayer/actions/workflows/ci.yml)

Reproductor de música, vídeo y streaming para el navegador que, mientras reproduce un archivo, muestra cómo está construido (fotogramas I, P y B, bitrate, espectro, sonoridad) y comprueba si cumple las especificaciones de entrega de una televisión, YouTube o Spotify. Se instala como aplicación web progresiva y procesa todo en local: los archivos del usuario no se envían a ningún servidor.

Proyecto de prácticas de **Multimedia** · Grado en Ingeniería Informática · Escuela Superior de Informática de Ciudad Real (UCLM) · curso 2026/27 · tema *Reproductor de contenido audiovisual*.

![Pantalla de bienvenida](docs/img/bienvenida.jpg)

## Contenido

1. [Funcionalidades](#1-funcionalidades)
2. [Requisitos del sistema](#2-requisitos-del-sistema)
3. [Instalación y ejecución](#3-instalación-y-ejecución)
4. [Manual de uso](#4-manual-de-uso)
5. [Arquitectura](#5-arquitectura)
6. [Pruebas](#6-pruebas)
7. [Limitaciones conocidas](#7-limitaciones-conocidas)
8. [Documentación adicional](#8-documentación-adicional)
9. [Tecnologías y referencias](#9-tecnologías-y-referencias)
10. [Autores](#10-autores)

## 1. Funcionalidades

La tabla relaciona cada funcionalidad exigida en el enunciado con su implementación.

| Requisito del enunciado | Implementación | Módulos |
|---|---|---|
| Visualización y reproducción | Biblioteca de audio y vídeo con etiquetas y carátula leídas del archivo; letra sincronizada (LRC); subtítulos (SRT, WebVTT); aleatorio, repetición, velocidad, imagen en imagen y pantalla completa | `player/`, `media/` |
| Interacción con el usuario | Arrastrar y soltar, atajos de teclado, ecualizador paramétrico de 5 bandas, navegación desde la letra y desde la radiografía, comparador A/B | `player/`, `viz/`, `lab/` |
| Interacción con otros sistemas Hw/Sw | Media Session API: metadatos y controles en el sistema operativo, teclas multimedia, auriculares y pantalla de bloqueo | `player/session.js` |
| Comunicación | Streaming adaptativo HLS con selección de calidad y gráfica de ancho de banda | `stream/` |
| Descarga y actualización | Copias sin conexión en IndexedDB, descarga de archivos, aplicación instalable con aviso de nueva versión | `player/offline.js`, `pwa.js` |
| Compresión | Conversión a tres calidades con medida de PSNR y SSIM; banco de pruebas con H.264, MPEG-4 Part 2, VP8 y Motion JPEG y curva tasa-distorsión | `player/save.js`, `lab/` |

Funcionalidades de análisis que van más allá del enunciado:

- **Radiografía del archivo.** Vídeo: tipo de cada fotograma, estructura del GOP, reparto de bytes por tipo, bitrate en el tiempo y cortes de escena. Audio: forma de onda, pico, RMS, factor de cresta, saturación, correlación estéreo y frecuencia de corte del espectro.
- **Medidores de audio en tiempo real:** espectrograma, onda coloreada por bandas, picos y sonoridad (ITU-R BS.1770), estereómetro, espectro con modelo psicoacústico y osciloscopio.
- **Monitores de vídeo:** forma de onda de luminancia, vectorscopio, histograma y cebra.
- **Control de calidad de entrega:** evaluación frente a EBU R128/R103, la guía de subida de YouTube o la normalización de Spotify, con explicación de cada fallo, corrección automática de la sonoridad e informe descargable.

## 2. Requisitos del sistema

| Componente | Versión |
|---|---|
| Node.js | 20 o superior (probado con 22) |
| npm | 10 o superior |
| Navegador | Chrome o Edge 120+ (recomendado). Firefox 120+ funciona, salvo imagen en imagen y la instalación como aplicación |

## 3. Instalación y ejecución

```bash
git clone https://github.com/edumtn/Codeclab-MediaPlayer.git
cd Codeclab-MediaPlayer
npm install
npm run dev          # servidor de desarrollo en http://localhost:5173
```

Versión de producción, necesaria para probar el modo sin conexión y la instalación:

```bash
npm run build        # genera dist/
npm run preview      # sirve dist/ en http://localhost:4173
```

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo con recarga automática |
| `npm run build` | Compila la aplicación y el service worker en `dist/` |
| `npm run preview` | Sirve la compilación de `dist/` |
| `npm test` | Ejecuta las pruebas unitarias |

> **Windows:** si PowerShell bloquea `npm` por la directiva de ejecución, usa `npm.cmd` (`npm.cmd install`, `npm.cmd run dev`).

El núcleo de ffmpeg.wasm (unos 30 MB) se descarga la primera vez que se usa la compresión o el análisis de vídeo y queda en la caché del navegador.

## 4. Manual de uso

### 4.1 Primeros pasos

Con la biblioteca vacía, la aplicación muestra una pantalla de bienvenida con tres formas de empezar: **Abrir archivos**, arrastrar archivos a la zona de la derecha o **Probar con una canción y un vídeo**, que carga dos ejemplos incluidos en la aplicación. Un archivo `.srt`, `.vtt` o `.lrc` con el mismo nombre que un audio o un vídeo se asocia a él automáticamente.

Al añadir el primer archivo aparece la lista **Primeros pasos**, que se marca sola a medida que se usa cada función.

### 4.2 Reproductor

![Reproductor con una canción y su letra](docs/img/reproductor.jpg)

| Zona | Uso |
|---|---|
| Biblioteca | Filtra por música, vídeos o streams. La ✕ quita un elemento y el aviso permite deshacerlo |
| Escenario | Música: carátula y letra (al pulsar una línea, salta a ella). Vídeo: imagen y subtítulos. Sobre la barra de progreso se dibuja la forma de onda o el bitrate |
| Añadir subtítulos o letra | Asocia un archivo de texto al elemento que suena |
| Guardar sin conexión | Convierte el archivo a calidad Alta, Media o Ahorro de datos, informa del tamaño y de la pérdida de calidad y lo guarda en el navegador |
| Medidores y monitores | Cada módulo se activa o se desactiva desde su botón |
| Radiografía | Pulsa en la gráfica o en un momento destacado para saltar a ese instante |
| Ecualizador | Cinco bandas y ajustes predefinidos, con la curva de respuesta real |
| Control de calidad | Elige el destino. **Corregir la sonoridad** crea una copia ajustada y **Descargar informe** guarda el resultado en HTML |
| Información técnica | Contenedor, códecs, resolución, frecuencia de muestreo, fotogramas perdidos y paleta de la carátula |

### 4.3 Streaming

Introduce la URL de una lista `.m3u8` o elige un stream de prueba y pulsa **Reproducir stream**. La gráfica compara el ancho de banda estimado con el bitrate de la calidad en uso. Para provocar un cambio de calidad, limita la red desde las herramientas de desarrollo del navegador (*Network → Fast 4G*).

### 4.4 Avanzado

Elige un vídeo (o **Usar el vídeo de ejemplo**), el códec, el CRF, la resolución y la duración del fragmento, y pulsa **Comprimir y medir**. **Generar curva** repite la compresión con CRF 18, 23, 28, 33 y 38 y dibuja la curva tasa-distorsión. El comparador muestra original y comprimido con cortinilla, zoom ×2/×4 y diferencia amplificada.

### 4.5 Atajos de teclado

| Tecla | Acción |
|---|---|
| Espacio | Reproducir o pausar |
| ← / → | Retroceder o avanzar 5 s |
| ↑ / ↓ | Subir o bajar el volumen |
| N / P | Siguiente o anterior |
| F | Pantalla completa |
| M | Silenciar |
| C | Subtítulos |

## 5. Arquitectura

Aplicación de una sola página en JavaScript (módulos ES) sin framework, empaquetada con Vite. Un único elemento `<video>` reproduce audio, vídeo y streams; el resto de módulos se suscriben a los eventos del reproductor y no se llaman entre sí.

```mermaid
flowchart LR
  subgraph Entrada
    F[Archivos locales] --> P
    H[Stream HLS] -->|hls.js| P
  end
  P[player<br/>biblioteca y &lt;video&gt;] -- eventos --> UI[Vista de música<br/>información técnica]
  P -- eventos --> X[Radiografía y<br/>control de calidad]
  P -->|MediaElementSource| WA[Web Audio<br/>ecualizador y ponderación K]
  WA --> AW[AudioWorklet<br/>sonoridad BS.1770]
  WA --> M[Medidores]
  P --> SC[Monitores de vídeo]
  X --> FF[ffmpeg.wasm<br/>ffprobe, ebur128, signalstats]
  S[Guardar sin conexión<br/>y Avanzado] --> FF
  S --> DB[(IndexedDB)]
  P --> MS[Media Session API]
```

Interfaz pública del reproductor (`src/player/player.js`):

```js
player.add(item) · player.play(item) · player.remove(item) · player.update(item)
player.on('change' | 'update' | 'remove' | 'render-item' | 'render' | 'text', fn)
player.setSourceHandler(kind, (video, item) => cleanup)
```

```
src/
  main.js            punto de entrada
  ui.js              formato de números, avisos e iconos
  onboarding.js      bienvenida, ejemplos y primeros pasos
  pwa.js             service worker e instalación
  player/            reproductor, biblioteca, música, sin conexión, radiografía, control de calidad
  media/             metadatos, subtítulos y letras, paleta de color
  analysis/          análisis de audio (PCM) y de vídeo (paquetes)
  audio/             grafo de Web Audio y medida de sonoridad
  viz/               ecualizador, medidores y monitores de vídeo
  qc/                perfiles de entrega
  stream/            streaming HLS
  lab/               ffmpeg.wasm, banco de pruebas, comparador y curva
test/                pruebas unitarias (node:test)
docs/                decisiones de diseño e imágenes
```

## 6. Pruebas

`npm test` ejecuta las pruebas unitarias de la lógica que no depende del navegador: conversión de SRT a WebVTT y lectura de LRC, cálculo de sonoridad con las puertas de BS.1770, evaluación de los perfiles de entrega y formato de números. Las mismas pruebas y la compilación se ejecutan en GitHub Actions con cada *push*.

Además, la aplicación se ha probado de extremo a extremo en Chrome a 1440 y 420 px de ancho. Resultados de referencia:

| Prueba | Resultado |
|---|---|
| Frecuencia de corte: FLAC / MP3 320 kbps / MP3 128 kbps | Sin corte / 20,2 kHz / 16,8 kHz |
| Tipos de fotograma, x264 `ultrafast` frente a preset por defecto | I 2, P 298, B 0 frente a I 6, P 79, B 215 |
| Corrección de sonoridad de un máster a −6,5 LUFS (perfil Spotify) | −14,0 LUFS tras la corrección |
| Archivo de entrada de 2,3 GB en «Avanzado» | Procesado sin copiarlo a memoria (WORKERFS) |

## 7. Limitaciones conocidas

- **H.265 y VP9** no están disponibles: el núcleo de un hilo de ffmpeg.wasm se bloquea o falla con ellos.
- **MJPEG y MPEG-4 Part 2** no se pueden reproducir en Chrome; se muestra una copia H.264 casi sin pérdida y las métricas se calculan sobre el archivo real.
- La compresión con ffmpeg.wasm (un hilo, sin SIMD nativo) es mucho más lenta que FFmpeg nativo; por eso «Avanzado» trabaja con fragmentos de pocos segundos.
- El **pico real** de los medidores es una aproximación por interpolación ×4; el del control de calidad lo calcula `ebur128` de FFmpeg.
- Los **monitores de vídeo** trabajan sobre el fotograma ya convertido a RGB por el navegador; los niveles YUV originales solo se miden en el control de calidad.
- El **streaming** necesita conexión y que el servidor permita CORS.

## 8. Documentación adicional

- [docs/DECISIONES.md](docs/DECISIONES.md): decisiones de diseño e implementación y su relación con el temario.
- [CONTRIBUTING.md](CONTRIBUTING.md): flujo de trabajo con Git, convenciones de código y reparto de módulos.

## 9. Tecnologías y referencias

| Biblioteca | Uso |
|---|---|
| [Vite](https://vite.dev) | Servidor de desarrollo y empaquetado |
| [ffmpeg.wasm](https://ffmpegwasm.netlify.app/) | Compresión, conversión y análisis con FFmpeg en WebAssembly |
| [hls.js](https://github.com/video-dev/hls.js) | Reproducción HLS sobre Media Source Extensions |
| [music-metadata](https://github.com/Borewit/music-metadata) | Etiquetas y carátulas |
| [idb-keyval](https://github.com/jakearchibald/idb-keyval) | Almacenamiento en IndexedDB |
| [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) | Service worker y manifiesto |
| [IBM Plex Sans](https://fontsource.org/fonts/ibm-plex-sans) | Tipografía incluida en el paquete |

APIs del navegador: Web Audio API, AudioWorklet, Media Session API, Picture-in-Picture, IndexedDB y Cache Storage.

Normas y especificaciones: [ITU-R BS.1770](https://www.itu.int/rec/R-REC-BS.1770), [EBU R 128](https://tech.ebu.ch/publications/r128), [EBU Tech 3342](https://tech.ebu.ch/publications/tech3342), [EBU R 103](https://tech.ebu.ch/publications/r103), [YouTube: recommended upload encoding settings](https://support.google.com/youtube/answer/1722171), [Spotify: loudness normalization](https://support.spotify.com/artists/article/loudness-normalization/), [W3C Media Session](https://www.w3.org/TR/mediasession/), [RFC 8216 (HLS)](https://www.rfc-editor.org/rfc/rfc8216).

## 10. Autores

| Nombre | Responsabilidad principal |
|---|---|
| Eduardo Martín Muñoz | Reproductor y biblioteca, sin conexión y PWA, radiografía, control de calidad, streaming, interfaz |
| Carlos Llamas Megía | Análisis de audio y vídeo, medidores y monitores, ffmpeg.wasm y banco de pruebas |
