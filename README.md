# CodecLab Player

**Reproductor multimedia** para música, vídeo, texto sincronizado y streaming, que además enseña **cómo está construido por dentro cada archivo** (Radiografía). Lee las etiquetas y carátulas de las canciones, muestra la letra sincronizada (.lrc) y los subtítulos (.srt/.vtt), tiene ecualizador de 5 bandas, panel de información técnica y streaming adaptativo HLS. Permite **guardar sin conexión** en distintas calidades: comprime en el propio navegador (ffmpeg.wasm) e indica cuánto se ahorra y cuánta calidad se pierde. Se instala como app (PWA) y funciona sin conexión.

Proyecto de prácticas · Multimedia · Grado en Ingeniería Informática · ESI Ciudad Real (UCLM) · Curso 2026-27 · Tema: **Reproductor de contenido audiovisual**

## Arrancar el proyecto

Necesitáis [Node.js](https://nodejs.org) 20 o superior.

```bash
npm install
npm run dev        # desarrollo: http://localhost:5173
npm run build      # versión final en dist/
npm run preview    # probar la versión final (aquí sí funciona la PWA)
```

**Despliegue (requisito "mínima instalación"):** conectad el repositorio de GitHub a [Netlify](https://netlify.com) o [Vercel](https://vercel.com) con el comando de build `npm run build` y la carpeta `dist`. Cada `git push` publica una versión nueva y la app avisa al usuario de que puede actualizar.

## Cómo cubrimos los requisitos del enunciado

| Requisito | Dónde |
|---|---|
| Visualización / reproducción | Biblioteca de música y vídeos, vista de música con carátula, letra sincronizada, subtítulos, controles propios, aleatorio/repetir, velocidad, imagen en imagen (`src/player/`) |
| Interacción | Arrastrar y soltar, atajos de teclado, ecualizador, pulsar una línea de la letra o un punto de la radiografía para saltar, comparador A/B, deshacer al quitar (`src/player/`, `src/viz/audio.js`) |
| Interacción con otros sistemas Hw/Sw | Media Session API: carátula y controles en el sistema operativo, teclas multimedia, auriculares y pantalla de bloqueo (`src/player/session.js`) |
| Análisis del contenido | **Radiografía**: estructura GOP con fotogramas I/P/B, bitrate en el tiempo, cortes de escena; en audio, dinámica, saturación, estéreo y frecuencia de corte (`src/analysis/`, `src/player/xray.js`) |
| Comunicación | Streaming adaptativo HLS con gráfica de ancho de banda (`src/stream/hls.js`) |
| Descarga / actualización | «Guardar sin conexión» en IndexedDB, descarga de archivos, PWA instalable con aviso de versión nueva (`src/player/offline.js`, `src/pwa.js`) |
| Compresión | «Guardar sin conexión» en calidad Alta/Media/Ahorro (H.264, AAC, Opus) con PSNR/SSIM; banco de pruebas de códecs en «Avanzado» (`src/player/save.js`, `src/lab/`) |

**Tipos de contenido multimedia que maneja:**
- **Audio:** MP3, AAC/M4A, FLAC, OGG, Opus, WAV… con lectura de etiquetas ID3/MP4/Vorbis y carátula.
- **Vídeo:** MP4/H.264, WebM/VP8-VP9… con miniatura automática.
- **Texto sincronizado:** subtítulos SRT (se convierten a WebVTT) y VTT, y letras LRC estilo karaoke.
- **Imagen:** carátulas de álbum y miniaturas.
- **Streaming:** HLS (lista .m3u8 + segmentos).

**Relación con el temario:**
- Tema 1: formatos de audio y vídeo, muestreo y canales, métricas de calidad (PSNR, SSIM).
- Tema 2: ratio de compresión y medidas de error.
- Tema 3: compresión con pérdida y DCT (visible con el comparador en «Avanzado»).
- Tema 4: estándares MPEG (MP3/AAC, H.264/MPEG-4), intra frente a inter-cuadro y streaming.

**Medidores de audio (estilo MiniMeters):**
- Seis módulos en directo: espectrograma, onda RGB, picos y LUFS, estereómetro, espectro con nota y osciloscopio.
- La sonoridad se mide según ITU-R BS.1770 con un AudioWorklet (ponderación K, bloques de 100 ms, puertas de −70 LUFS y −10 LU) y pico real con sobremuestreo ×4.
- El espectro dibuja el **umbral de audición y la curva de enmascaramiento** (bandas Bark, dispersión de Schroeder, umbral de Terhardt) y sombrea lo que un codificador perceptual podría descartar: el modelo psicoacústico del Tema 4 en directo.

**Monitores de vídeo:**
- Forma de onda de luminancia (BT.709), vectorscopio con colores al 75 % y línea de tono de piel, histograma RGB y cebra al 95 % sobre el vídeo.

**Control de calidad de entrega (idea de negocio):**
- El QC que hacen las televisiones antes de emitir, gratis en el navegador para creadores.
- Perfiles: televisión (EBU R128 y R103), YouTube (guía oficial de subida) y música en streaming (guía de normalización de Spotify).
- Mide la sonoridad con `ebur128` de ffmpeg y los niveles YUV con `signalstats` en los fotogramas clave.
- Corrige la sonoridad con un clic (`loudnorm` lineal en dos pasadas) y descarga un informe HTML.
- **ffprobe en su propia instancia:** en ffmpeg.wasm 0.12, tras un `ffprobe` la siguiente ejecución en la misma instancia aborta. Lo comprobamos y lo resolvimos separando las instancias. Esto también arregló las medidas de «Guardar sin conexión» justo después de la Radiografía.

**Radiografía del archivo (lo más original del proyecto):**
- **Vídeo.** Se leen los *paquetes* del flujo con ffprobe (ffmpeg.wasm) sin decodificar ningún fotograma, así que es rápido. El tipo de cada fotograma se deduce así:
  - clave → **I**;
  - tiempo de presentación anterior a uno ya recibido → **B**, porque el códec lo envía tarde para usar un fotograma futuro como referencia;
  - el resto → **P**.
- **Resultados en vídeo:** la estructura del primer GOP (barras con su tamaño real), la longitud del GOP, cuánto ocupa de media cada tipo, el reparto de bytes, el bitrate a lo largo del tiempo, los momentos más exigentes y los fotogramas clave fuera del intervalo regular (cortes de escena). Ejemplo real: con `-preset ultrafast` x264 no usa fotogramas B (I 2, P 298, B 0); con el preset por defecto sí (I 6, P 79, B 215), y un I ocupa 5,2 veces lo que un B.
- **Audio.** Se decodifica con `decodeAudioData` y se mide sobre el PCM: pico, RMS, factor de cresta, rango dinámico, saturación, silencios y correlación estéreo.
- **Frecuencia de corte** (FFT propia con ventana de Hann). Detecta la huella de la compresión con pérdida. Probado: FLAC sin corte, MP3 a 128 kbps cortado en 16,8 kHz y MP3 a 320 kbps en 20,2 kHz.
- **Mapa sobre la barra de progreso:** onda en audio y bitrate con fotogramas clave en vídeo, como hacen SoundCloud o YouTube.

**Primera experiencia y producto (rediseño final):**
- **Bienvenida en lugar de un reproductor vacío.** Con la biblioteca vacía se ve un titular que explica qué hace la app, dos botones («Abrir archivos» y «Probar con una canción y un vídeo») y una zona para soltar archivos con el dibujo de un GOP. Los paneles de medidores y herramientas no aparecen hasta que hay algo que medir.
- **Ejemplos incluidos** en `public/ejemplos/` (canción con carátula y letra .lrc, y vídeo con subtítulos .srt; 1,7 MB en total). Sirven para la demo de clase sin depender de la wifi. «Avanzado» también tiene «Usar el vídeo de ejemplo».
- **Primeros pasos.** Una lista de seis pasos que se marcan solos al usar cada función: reproducir, añadir subtítulos, saltar desde la radiografía, pasar el control de calidad y guardar sin conexión. Empieza con un paso hecho, se puede ocultar y se recupera desde Ayuda (`src/onboarding.js`).
- **Menú superior** con el logo, las tres secciones y el botón de Ayuda, que reúne la descripción de cada sección y los atajos de teclado. En el móvil, las secciones pasan a una barra inferior al alcance del pulgar.
- **Nuevo logo:** las esquinas de un visor (azul, analizar) alrededor del triángulo de reproducir (ámbar, reproducir). Son las dos mitades de la app.
- **Fondo ambiental:** un resplandor tenue que toma el color dominante de la carátula que suena, calculado con el mismo k-means.
- Se eliminó el módulo vacío `viz/yuv.js`.

**Decisiones técnicas para la memoria:**
- **Color dinámico** a partir de la carátula con **k-means propio** (k = 5 sobre la imagen reducida a 48×48). Es la cuantización de color del Tema 1 aplicada a la interfaz, como hacen Spotify o YouTube Music. La paleta se muestra en «Información técnica».
- **Cola única para ffmpeg.wasm:** no es reentrante, así que análisis, conversión y medidas se ejecutan en serie.
- **Auditoría con las Web Interface Guidelines de Vercel:**
  - enlace para saltar al contenido;
  - iconos ocultos a los lectores de pantalla;
  - números con `Intl.NumberFormat`;
  - espacios de no separación en las unidades;
  - colores explícitos en los `<select>` (modo oscuro de Windows);
  - `overscroll-behavior` en el diálogo;
  - `touch-action: manipulation`;
  - imágenes con dimensiones;
  - **deshacer** al quitar algo de la biblioteca.
- **Un único `<video>` para audio y vídeo,** conectado a la Web Audio API: así el ecualizador y el espectro funcionan con todo lo que suena.
- **Lectura de metadatos en el navegador** con music-metadata. No hace falta servidor y funciona sin conexión.
- **Conversión de SRT a WebVTT al vuelo,** porque el navegador solo entiende WebVTT.
- **Entrada a ffmpeg con WORKERFS** (sin copiarla a memoria), lo que permite trabajar con archivos de varios GB. Los vídeos de más de 10 minutos se guardan recortados para que la conversión no se eternice.
- **Previsualización de MJPEG y MPEG-4 Part 2:** Chrome y Edge no los reproducen, así que se ven mediante una copia H.264 casi sin pérdida. Las métricas usan el archivo real.
- **Códecs descartados:** H.265 y VP9 no funcionan en el núcleo de un solo hilo de ffmpeg.wasm. Se eligió ese núcleo para no depender de cabeceras COOP/COEP.

## Estructura y responsables

```
src/
  main.js              conecta todo                                    (los dos)
  ui.js                colores, avisos, formatos                       (los dos)
  player/player.js     reproductor, biblioteca, controles, subtítulos  → Eduardo
  player/music.js      vista de música y letra sincronizada            → Eduardo
  player/info.js       panel de información técnica                    → Eduardo
  player/offline.js    biblioteca sin conexión (IndexedDB)             → Eduardo
  player/save.js       «Guardar sin conexión» (calidades + resultado)  → Eduardo
  player/xray.js       Radiografía (gráficas y mapa de la barra)       → Eduardo
  player/session.js    Media Session API + color dinámico              → Eduardo
  media/palette.js     k-means sobre la carátula                       → Eduardo
  analysis/video.js    GOP, I/P/B, bitrate, cortes de escena           → compañero
  analysis/audio.js    dinámica, estéreo, FFT y frecuencia de corte    → compañero
  audio/loudness-worklet.js  AudioWorklet de medida (100 ms)          → compañero
  audio/loudness.js    LUFS M/S/I, LRA y pico real (BS.1770)           → compañero
  viz/meters.js        medidores estilo MiniMeters + psicoacústica     → compañero
  viz/scopes.js        monitores de vídeo y cebra                      → compañero
  qc/profiles.js       perfiles de entrega y comprobaciones            → Eduardo
  player/qc.js         control de calidad: panel, corrección, informe  → Eduardo
  media/metadata.js    etiquetas, carátulas, miniaturas                → Eduardo
  media/text.js        SRT→WebVTT, LRC                                 → Eduardo
  stream/hls.js        streaming HLS + gráfica                         → Eduardo
  pwa.js               instalación / actualización                     → Eduardo
  onboarding.js        bienvenida, ejemplos, primeros pasos y ayuda    → Eduardo
  audio/engine.js      grafo Web Audio + ecualizador                   → compañero
  viz/audio.js         espectro + curva del ecualizador                → compañero
  lab/ffmpeg.js        motor de conversión + PSNR/SSIM                 → compañero
  lab/lab.js           «Avanzado»: banco de pruebas de códecs          → compañero
  lab/compare.js       comparador A/B                                  → compañero
  lab/rdchart.js       curva tasa-distorsión                           → compañero
```

### Contrato entre módulos (no cambiarlo sin avisar al otro)
```js
player.play({ id, label, src, kind, media, blob?, title?, artist?, cover?, subtitles?, lyrics?, metrics? })
// kind: 'file' | 'hls' | 'lab' | 'copy'   media: 'audio' | 'video' | 'hls'
player.add(item)
player.on('change' | 'update' | 'remove' | 'render-item' | 'render' | 'text', fn)
player.setSourceHandler(kind, (video, item) => cleanupFn)
player.video   // el <video>, para los visualizadores
```

## Reparto de tareas

**Ya hecho (además de lo anterior):** Radiografía de vídeo y audio, mapa en la barra de progreso, Media Session API, color dinámico desde la carátula, deshacer al quitar y auditoría de interfaz.

**Ya hecho antes:**
- Biblioteca con música, vídeos y streams.
- Etiquetas y carátulas.
- Vista de música con letra sincronizada.
- Subtítulos SRT/VTT.
- Aleatorio y repetir.
- Ecualizador de 5 bandas con curva de respuesta.
- Información técnica.
- «Guardar sin conexión» con 3 calidades y comparador.
- Streaming HLS, PWA y banco de pruebas en «Avanzado».

**Eduardo**
- [ ] Recordar la posición de reproducción de cada archivo
- [ ] Mostrar el espacio usado (`navigator.storage.estimate()`)
- [ ] Desplegar en Netlify/Vercel

**Compañero**
- [ ] Guardar el ajuste del ecualizador en localStorage
- [ ] Modo forma de onda en el panel del ecualizador
- [ ] En «Avanzado»: exportar resultados a CSV y la curva a PNG (para la memoria)

**Para la memoria (los dos):** en el apartado III, una figura con la estructura GOP de un vídeo codificado con `ultrafast` frente al preset por defecto, y otra con el espectro de un FLAC frente a un MP3 de 128 kbps. Son resultados propios medidos con la app.

**Para la demo (los dos):** preparad 2 o 3 canciones con carátula y su `.lrc`, un vídeo corto con su `.srt` y un vídeo con mucho detalle para «Guardar sin conexión» y el comparador. Tenedlo todo en local.

### Memoria (PDF, 12 páginas como máximo)
| Apartado | Quién |
|---|---|
| I. Descripción general | Eduardo |
| II. Requisitos | Compañero |
| III. Decisiones de diseño e implementación | Cada uno su parte |
| IV. Conclusiones | Los dos |
| V. Bibliografía | Compañero |
| VI. Manual de instalación/ejecución | Eduardo |
| VII. Manual de usuario (con capturas) | Eduardo |

## Calendario

| Día | Objetivo |
|---|---|
| Lun 30 nov | Subir este esqueleto a GitHub, que los dos lo arranquéis y primer despliegue |
| Mar 1 dic | Cada uno, sus TODO prioritarios |
| Mié 2 dic | Terminar e integrar por la noche (`git pull` y probar juntos) |
| Jue 3 dic | **Congelar el código a mediodía.** Capturas, tabla de resultados y memoria |
| Vie 4 dic | Revisar la memoria, montar el ZIP y **entregar por la mañana** |
| 9–16 dic | Presentación de 15 minutos con demo en directo |

**Entrega:** `Proyecto_multimedia_grupo_practicas_NN.zip`, que contiene:
- `alumnos.txt`: nombres, número de identificación y grupo.
- `repositorio.txt`: enlace a GitHub.
- La memoria en PDF.

La sube solo uno de los dos.

## Git en 4 comandos (para no pisarse)
```bash
git pull                     # antes de empezar a trabajar
git add -A
git commit -m "lab: comparador A/B con cortinilla"
git push                     # al terminar cada tarea
```
Como cada uno toca sus propios archivos, los conflictos deberían ser raros. Si alguno tiene que cambiar `main.js` o `index.html`, que avise al otro.

## Librerías externas
- [ffmpeg.wasm](https://ffmpegwasm.netlify.app/): FFmpeg compilado a WebAssembly.
- [hls.js](https://github.com/video-dev/hls.js): reproducción HLS sobre Media Source Extensions.
- [idb-keyval](https://github.com/jakearchibald/idb-keyval): almacenamiento en IndexedDB.
- [music-metadata](https://github.com/Borewit/music-metadata): etiquetas y carátulas.
- [Media Session API (W3C)](https://www.w3.org/TR/mediasession/): integración con el sistema.
- [EBU R 128](https://tech.ebu.ch/publications/r128), [ITU-R BS.1770](https://www.itu.int/rec/R-REC-BS.1770) y [EBU R 103](https://tech.ebu.ch/publications/r103): sonoridad y niveles de vídeo.
- [YouTube: recommended upload encoding settings](https://support.google.com/youtube/answer/1722171) y [Spotify: loudness normalization](https://support.spotify.com/artists/article/loudness-normalization/).
- [MiniMeters](https://minimeters.app/): referencia de diseño de los medidores de audio.
- [Web Interface Guidelines (Vercel)](https://github.com/vercel-labs/web-interface-guidelines): auditoría de interfaz.
- [IBM Plex Sans](https://fontsource.org/fonts/ibm-plex-sans) (Fontsource): tipografía empaquetada.
- [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) (Workbox): service worker y manifiesto.
- Web Audio API, Media Session API y Cache Storage, nativas del navegador.
