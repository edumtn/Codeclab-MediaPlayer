# CodecLab Player

Reproductor de contenido audiovisual con **laboratorio de compresión**: reproduce vídeo y audio local o en streaming HLS, comprime en el propio navegador con distintos códecs (ffmpeg.wasm) y mide la calidad resultante con **PSNR y SSIM**. Funciona como PWA: se instala y se usa sin conexión.

Proyecto de prácticas · Multimedia · Grado en Ingeniería Informática · ESI Ciudad Real (UCLM) · Curso 2026-27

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
| Descarga / actualización | PWA instalable (botón «Instalar app»), vídeos guardados en IndexedDB para usarlos sin conexión, descarga de los archivos comprimidos y aviso de versión nueva (`src/pwa.js`, `src/player/offline.js`) |
| Comunicación | Streaming adaptativo HLS con gráfica de ancho de banda y lecturas en directo (`src/stream/hls.js`) |
| Visualización / reproducción | Reproductor con controles propios, lista, velocidad, imagen en imagen, pantalla completa y espectro de audio (`src/player/player.js`, `src/viz/audio.js`) |
| Interacción | Arrastrar y soltar, atajos de teclado, comparador A/B con cortinilla, zoom y paso de fotograma (`src/lab/compare.js`) |
| Compresión | ffmpeg.wasm con H.264, MPEG-4 Part 2, VP8 y Motion JPEG, métricas PSNR/SSIM y curva tasa-distorsión (`src/lab/`) |

**Relación con el temario:**
- Tema 1: métricas de calidad con referencia completa (PSNR, SSIM) y formatos de color.
- Tema 2: ratio de compresión, medidas de error y curva tasa-distorsión.
- Tema 3: compresión con pérdida y DCT. Los bloques de 8×8 se ven con zoom ×4 y en el modo «Diferencia».
- Tema 4: estándares de vídeo y comparación intra-cuadro (MJPEG) frente a inter-cuadro (H.264/MPEG-4/VP8).

**Decisiones técnicas a explicar en la memoria:**
- **Lectura del vídeo de entrada:** se monta con WORKERFS en lugar de copiarlo a la memoria de WebAssembly. Así funcionan archivos de varios GB (probado con 2,5 GB).
- **Previsualización:** Chrome y Edge no reproducen MJPEG ni MPEG-4 Part 2. Para verlos se genera una copia H.264 casi sin pérdida (CRF 4) que conserva los artefactos. Las métricas y la descarga usan siempre el archivo real.
- **Códecs descartados:** H.265 y VP9 no funcionan en el núcleo de un solo hilo de ffmpeg.wasm (H.265 se cuelga y VP9 falla por memoria). Usamos ese núcleo para no depender de las cabeceras COOP/COEP del servidor.
- **Diseño visual:** los colores de cada códec salen de las barras de color SMPTE y se usan con el mismo significado en toda la app. La tipografía Barlow va empaquetada para que funcione sin conexión.

## Estructura y responsables

```
src/
  main.js              conecta todo (los dos)
  ui.js                colores de códec, avisos, formatos       (los dos)
  player/player.js     reproductor + controles + lista + atajos → Eduardo
  player/offline.js    guardar sin conexión (IndexedDB)         → Eduardo
  stream/hls.js        streaming HLS + gráfica                  → Eduardo
  pwa.js               instalación / actualización              → Eduardo
  lab/ffmpeg.js        motor de compresión + PSNR/SSIM          → compañero
  lab/lab.js           interfaz del laboratorio                 → compañero
  lab/compare.js       comparador A/B (cortinilla, zoom, diff)  → compañero
  lab/rdchart.js       curva tasa-distorsión (SVG)              → compañero
  viz/audio.js         espectro + ecualizador                   → compañero
  viz/yuv.js           vista Y/Cb/Cr (si da tiempo)             → compañero
```

Cada archivo empieza con su lista de `TODO` y pistas para hacerlos.

### Contrato entre módulos (no cambiarlo sin avisar al otro)
```js
player.play({ id, label, src, kind, blob?, metrics? })  // kind: 'file' | 'hls' | 'lab'
player.add(item)
player.on('change' | 'remove' | 'render-item', fn)
player.setSourceHandler(kind, (video, item) => cleanupFn)
player.video   // el <video>, para los visualizadores
```

## Reparto de tareas

**Ya hecho:** controles propios del reproductor, arrastrar y soltar, velocidad, imagen en imagen, instalación como app, descarga de resultados, streams de ejemplo y lecturas de HLS, comparador A/B completo (cortinilla, zoom, modo diferencia, paso de fotograma) y curva tasa-distorsión con barrido de CRF.

**Eduardo: reproducción, comunicación y descarga**
- [ ] Subtítulos WebVTT (botón CC)
- [ ] Media Session API (teclas multimedia y controles del sistema)
- [ ] Recordar la posición de reproducción de cada archivo y añadir los modos repetir/aleatorio
- [ ] Marcar los cambios de calidad en la gráfica HLS
- [ ] Mostrar el espacio usado (`navigator.storage.estimate()`)
- [ ] Desplegar en Netlify/Vercel

**Compañero: compresión y análisis**
- [ ] Ecualizador con BiquadFilterNode y modo forma de onda en el panel de espectro
- [ ] Exportar los resultados a CSV y la curva como PNG (para la memoria)
- [ ] Botón «Cancelar» durante la compresión
- [ ] *(Si da tiempo)* Vista Y/Cb/Cr (`src/viz/yuv.js`) o un mapa de calor del error en el comparador

**Opcional si sobra tiempo:** «Ver juntos», con reproducción sincronizada entre dos equipos usando PeerJS (WebRTC).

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
