# Decisiones de diseño e implementación

Cada decisión recoge el problema, la solución elegida y su justificación. Sirve de base para el apartado III de la memoria.

## Arquitectura

**Sin framework, con Vite y módulos ES.** La aplicación es una sola página con tres secciones. Un framework no aportaba nada a ese tamaño y habría añadido una capa entre el código y las APIs multimedia del navegador, que son el centro de la práctica.

**Un único `<video>` para audio y vídeo.** El elemento se conecta una sola vez a la Web Audio API (`createMediaElementSource` no admite una segunda llamada). Así el ecualizador, los medidores y el análisis funcionan con todo lo que suena, sea una canción, un vídeo o un stream.

**Los módulos se comunican a través de `player`.** El reproductor emite eventos (`change`, `update`, `remove`, `render-item`, `render`, `text`) y los demás módulos se suscriben. Ningún módulo llama directamente a otro, lo que permitió repartir el trabajo por archivos sin conflictos.

**Todo en el navegador.** Metadatos (music-metadata), conversión y análisis (ffmpeg.wasm) y almacenamiento (IndexedDB) funcionan sin servidor. Los archivos del usuario no salen de su equipo y la aplicación funciona sin conexión.

## Compresión con ffmpeg.wasm

| Problema | Decisión |
|---|---|
| El núcleo multihilo exige las cabeceras COOP/COEP, que no todos los alojamientos permiten | Núcleo de un hilo |
| H.265 y VP9 se cuelgan o fallan en ese núcleo | Se ofrecen H.264, MPEG-4 Part 2, VP8 y Motion JPEG |
| ffmpeg.wasm no admite dos operaciones a la vez | Cola única: análisis, conversión y medidas se ejecutan en serie |
| Copiar la entrada a la memoria de WebAssembly falla con archivos de más de ~2 GB | La entrada se monta con WORKERFS y se lee por trozos |
| Tras un `ffprobe`, la siguiente ejecución en la misma instancia termina con «Aborted()» | `ffprobe` usa una instancia propia |
| Chrome y Edge no reproducen Motion JPEG ni MPEG-4 Part 2 | Se genera una copia H.264 casi sin pérdida (CRF 4) solo para verla; las métricas usan el archivo real |

La calidad se mide con PSNR y SSIM con referencia completa, reescalando el comprimido al tamaño del original (`scale2ref`).

## Radiografía del archivo

**Vídeo.** Se leen los paquetes del flujo con `ffprobe` sin decodificar ningún fotograma, por eso es rápido incluso con archivos grandes. El tipo de cada fotograma se deduce así:

- paquete marcado como clave → I;
- tiempo de presentación anterior al de un paquete ya recibido → B, porque el códec lo envía tarde para usar un fotograma futuro como referencia;
- el resto → P.

Con eso se obtienen el GOP, el tamaño medio de cada tipo, el reparto de bytes, el bitrate en el tiempo y los fotogramas clave fuera del intervalo regular (cortes de escena). Resultado medido: con `-preset ultrafast`, x264 no usa fotogramas B (I 2, P 298, B 0); con el preset por defecto sí (I 6, P 79, B 215), y un fotograma I ocupa 5,2 veces lo que uno B.

**Audio.** Se decodifica con `decodeAudioData` y se mide sobre el PCM: pico, RMS, factor de cresta, rango dinámico, saturación, silencios y correlación estéreo. Una FFT propia con ventana de Hann detecta la frecuencia de corte que deja la compresión con pérdida. Resultados medidos: FLAC sin corte, MP3 a 128 kbps cortado en 16,8 kHz y MP3 a 320 kbps en 20,2 kHz.

## Medidores de audio

- Sonoridad según ITU-R BS.1770: ponderación K con dos BiquadFilter, un AudioWorklet que entrega la energía cada 100 ms, puertas de −70 LUFS y −10 LU, y LRA según EBU Tech 3342.
- Pico real aproximado con sobremuestreo ×4 por interpolación Catmull-Rom.
- Modelo psicoacústico en el espectro: bandas Bark, dispersión de Schroeder y umbral absoluto de Terhardt (0 dBFS = 96 dB SPL). Se sombrea lo que un codificador perceptual podría descartar.

## Monitores de vídeo

Forma de onda de luminancia con los coeficientes BT.709, vectorscopio en Cb/Cr con los colores al 75 % y la línea de tono de piel, histograma y cebra al 95 %. El navegador entrega el fotograma ya convertido a RGB, así que los niveles fuera de rango del YUV original los mide el control de calidad con `signalstats`.

## Control de calidad de entrega

Compara el archivo con tres perfiles: televisión (EBU R128 y R103), YouTube (guía oficial de subida) y Spotify (normalización a −14 LUFS). Mide la sonoridad con el filtro `ebur128` y los niveles YUV con `signalstats` sobre los fotogramas clave. La corrección aplica `loudnorm` en modo lineal con los valores medidos, de modo que la ganancia es constante y no altera la dinámica.

## Interfaz

- **Color dinámico:** k-means propio (k = 5) sobre la carátula reducida a 48×48. El color elegido tiñe el fondo, la letra activa y la barra de progreso.
- **Primera experiencia:** con la biblioteca vacía se muestra una bienvenida con dos acciones y ejemplos incluidos (1,7 MB), en lugar de un reproductor vacío. Una lista de primeros pasos se marca sola al usar cada función.
- **Navegación:** las secciones van en la cabecera y, en pantallas estrechas, en una barra inferior.
- **Accesibilidad:** enlace para saltar al contenido, foco visible, iconos ocultos a los lectores de pantalla, etiquetas en todos los botones de icono, controles accesibles con teclado y `prefers-reduced-motion`.
- **Formato:** números con `Intl.NumberFormat('es-ES')` y espacios de no separación entre cifra y unidad.

## Relación con el temario

| Tema | Dónde aparece |
|---|---|
| 1. Formatos, color y métricas | Formatos de audio y vídeo, YUV y submuestreo de croma, cuantización de color (k-means), PSNR y SSIM |
| 2. Medidas de error y tasa-distorsión | Ratio de compresión, curva tasa-distorsión en «Avanzado» |
| 3. Compresión con pérdida y DCT | Comparador A/B con zoom y diferencia, frecuencia de corte de los códecs de audio |
| 4. Estándares MPEG y streaming | Fotogramas I/P/B y GOP, intra frente a inter-cuadro, modelo psicoacústico, HLS |

## Trabajo futuro

- Recordar la posición de reproducción de cada archivo.
- Mostrar el espacio ocupado por las copias sin conexión (`navigator.storage.estimate()`).
- Exportar los resultados de «Avanzado» a CSV y la curva a PNG.
- Guardar el ajuste del ecualizador entre sesiones.
