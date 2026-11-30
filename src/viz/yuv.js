// ============================================================================
//  VISTA DIDÁCTICA Y / Cb / Cr — responsable: compañero (si da tiempo)
// ----------------------------------------------------------------------------
//  Idea: un botón en el reproductor que muestra, en un <canvas>, el fotograma
//  actual separado en luminancia (Y) y crominancias (Cb, Cr). Sirve para
//  explicar en la presentación por qué el submuestreo 4:2:0 apenas se nota
//  (el ojo es más sensible a la luminancia; Tema 1, formatos de color).
//
//  Pistas:
//    const c = canvas.getContext('2d', { willReadFrequently: true });
//    c.drawImage(video, 0, 0, w, h);
//    const img = c.getImageData(0, 0, w, h);   // RGBA
//    // BT.601:
//    //   Y  =  0.299 R + 0.587 G + 0.114 B
//    //   Cb = 128 - 0.168736 R - 0.331264 G + 0.5 B
//    //   Cr = 128 + 0.5 R - 0.418688 G - 0.081312 B
//    // Pintar Y en gris, Cb y Cr como gris también (o en falso color) en tres paneles.
//    // Usar requestVideoFrameCallback o requestAnimationFrame para actualizarlo.
//
//  Exportar:  export function initYUV(player, canvas) { ... }  e importarlo en main.js
// ============================================================================
export {};
