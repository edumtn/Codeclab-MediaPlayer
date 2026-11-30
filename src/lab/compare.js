// ============================================================================
//  COMPARADOR A/B — responsable: compañero
// ----------------------------------------------------------------------------
//  Objetivo: dos vídeos superpuestos (original y comprimido) sincronizados, con
//  una "cortinilla" que se arrastra para ver a la izquierda uno y a la derecha
//  el otro. Es lo que más luce en la demo: se ven los bloques de 8x8/16x16 de
//  la DCT y el emborronado del croma cuando el CRF es alto (Temas 3 y 4).
//
//  Pistas para implementarlo:
//    1. Crear un contenedor position:relative con dos <video> encima (absolute).
//    2. Al de arriba aplicarle  style.clipPath = `inset(0 ${100 - pct}% 0 0)`
//       y actualizar `pct` con el ratón (pointermove sobre el contenedor).
//    3. Sincronizar: el vídeo A manda. En 'play', 'pause' y 'seeked' de A,
//       copiar a B (b.currentTime = a.currentTime; b.play()/pause()).
//    4. Botón de zoom x2/x4 (transform: scale + transform-origin) para ver artefactos.
//    5. Extra: modo "diferencia" pintando |A-B| en un <canvas> con getImageData.
// ============================================================================

export function openCompare(root, originalFile, compressedItem) {
  // Versión mínima provisional: los dos vídeos lado a lado. ¡Sustituir por la cortinilla!
  root.innerHTML = `
    <h3>Comparación A/B (provisional)</h3>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:.5rem">
      <figure style="margin:0"><video id="ab-a" muted controls style="width:100%"></video><figcaption class="hint">Original</figcaption></figure>
      <figure style="margin:0"><video id="ab-b" muted style="width:100%"></video><figcaption class="hint">${compressedItem.label}</figcaption></figure>
    </div>`;
  const a = root.querySelector('#ab-a');
  const b = root.querySelector('#ab-b');
  a.src = URL.createObjectURL(originalFile);
  b.src = compressedItem.src;
  a.addEventListener('play', () => { b.currentTime = a.currentTime; b.play(); });
  a.addEventListener('pause', () => b.pause());
  a.addEventListener('seeked', () => (b.currentTime = a.currentTime));
}
