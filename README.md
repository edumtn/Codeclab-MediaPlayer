# CodecLab Player

**Reproductor multimedia** para música, vídeo, texto sincronizado y streaming. Lee las etiquetas y carátulas de las canciones, muestra la letra sincronizada (.lrc) y los subtítulos (.srt/.vtt), tiene ecualizador de 5 bandas, panel de información técnica y streaming adaptativo HLS. Permite **guardar sin conexión** en distintas calidades: comprime en el propio navegador (ffmpeg.wasm) e indica cuánto se ahorra y cuánta calidad se pierde. Se instala como app (PWA) y funciona sin conexión.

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
| Interacción | Arrastrar y soltar, atajos de teclado, ecualizador, pulsar una línea de la letra para saltar, comparador A/B (`src/player/`, `src/viz/audio.js`) |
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

**Decisiones técnicas para la memoria:**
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
  media/metadata.js    etiquetas, carátulas, miniaturas                → Eduardo
  media/text.js        SRT→WebVTT, LRC                                 → Eduardo
  stream/hls.js        streaming HLS + gráfica                         → Eduardo
  pwa.js               instalación / actualización                     → Eduardo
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
player.on('change' | 'update' | 'remove' | 'render-item' | 'text', fn)
player.setSourceHandler(kind, (video, item) => cleanupFn)
player.video   // el <video>, para los visualizadores
```

## Reparto de tareas

**Ya hecho:**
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
- [ ] Media Session API: carátula y controles en el sistema operativo y la pantalla de bloqueo del móvil
- [ ] Recordar la posición de reproducción de cada archivo
- [ ] Mostrar el espacio usado (`navigator.storage.estimate()`)
- [ ] Desplegar en Netlify/Vercel

**Compañero**
- [ ] Guardar el ajuste del ecualizador en localStorage
- [ ] Modo forma de onda en el panel del ecualizador
- [ ] En «Avanzado»: exportar resultados a CSV y la curva a PNG (para la memoria)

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
- [Barlow](https://fontsource.org/fonts/barlow) (Fontsource): tipografía empaquetada.
- [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) (Workbox): service worker y manifiesto.
- Web Audio API, Media Session API y Cache Storage, nativas del navegador.
