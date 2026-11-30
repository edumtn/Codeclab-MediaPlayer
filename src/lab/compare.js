// ============================================================================
//  COMPARADOR A/B — responsable: compañero (mantenimiento y mejoras)
// ----------------------------------------------------------------------------
//  Original (izquierda) y comprimido (derecha) superpuestos y sincronizados.
//   · Cortinilla: arrastrar sobre la imagen para mover la línea divisoria.
//   · Zoom ×2 / ×4: se amplía la zona bajo el ratón; se ven los bloques de la
//     DCT (8×8) y el emborronado del croma con CRF alto (Temas 3 y 4).
//   · Diferencia: |original − comprimido| amplificado ×4. Lo negro es idéntico;
//     lo brillante es lo que el códec ha descartado.
//   · Paso de fotograma ← → para analizar imagen a imagen.
//
//  Idea de mejora (si sobra tiempo):
//    [ ] Mapa de calor del error en falso color en lugar de diferencia RGB
//    [ ] PSNR del fotograma actual calculado en directo a partir de la diferencia
// ============================================================================
import { CODECS, fmtTime, fmtBytes, rangeFill, icon } from '../ui.js';

const GAIN = 4;

export function createComparator(root, hintEl) {
  let state = null; // { a, b, dur, fps, mode, zoom, pos, raf }

  showEmpty();

  function showEmpty() {
    root.innerHTML = `<div class="cmp-empty"><strong>Aquí verás el original y el comprimido superpuestos</strong>
      <span>Elige un vídeo, pulsa «Comprimir y medir» y arrastra la línea para comparar.</span></div>`;
  }

  function open(originalFile, result) {
    destroy();
    const meta = CODECS[result.codec];
    hintEl.textContent = 'Arrastra sobre la imagen para mover la cortinilla';
    root.innerHTML = `
      <div class="cmp-view" style="--c:${meta.color}">
        <div class="layer b"><div class="cmp-zoom"><video muted playsinline class="vb"></video><canvas></canvas></div></div>
        <div class="layer a"><div class="cmp-zoom"><video muted playsinline class="va"></video></div></div>
        <div class="cmp-handle"></div>
        <span class="cmp-label left">Original</span>
        <span class="cmp-label right">${meta.name}, CRF ${result.crf}, ${fmtBytes(result.size)}</span>
      </div>
      <div class="cmp-bar">
        <button class="icon" data-act="back" title="Fotograma anterior (←)" aria-label="Fotograma anterior">${icon.stepBack}</button>
        <button class="icon" data-act="play" title="Reproducir o pausar (espacio)" aria-label="Reproducir o pausar">${icon.play}</button>
        <button class="icon" data-act="fwd" title="Fotograma siguiente (→)" aria-label="Fotograma siguiente">${icon.stepFwd}</button>
        <span class="time"><span class="t">0:00</span> / ${fmtTime(result.duration)}</span>
        <input class="cmp-seek" type="range" min="0" max="1000" value="0" aria-label="Posición" />
        <div class="seg" data-group="mode" role="radiogroup" aria-label="Modo">
          <button class="on" data-v="split">Cortinilla</button><button data-v="diff">Diferencia</button>
        </div>
        <div class="seg" data-group="zoom" role="radiogroup" aria-label="Zoom">
          <button class="on" data-v="1">1×</button><button data-v="2">2×</button><button data-v="4">4×</button>
        </div>
      </div>`;

    const view = root.querySelector('.cmp-view');
    const a = root.querySelector('.va'), b = root.querySelector('.vb');
    const layerA = root.querySelector('.layer.a');
    const zooms = root.querySelectorAll('.cmp-zoom');
    const handle = root.querySelector('.cmp-handle');
    const seek = root.querySelector('.cmp-seek');
    const tEl = root.querySelector('.t');
    const playBtn = root.querySelector('[data-act=play]');
    a.src = URL.createObjectURL(originalFile);
    b.src = result.item.src;
    root.querySelectorAll('.layer').forEach((l) => Object.assign(l.style, { position: 'absolute', inset: 0 }));

    state = { a, b, dur: result.duration, fps: result.fps || 25, mode: 'split', zoom: 1, pos: 50, raf: 0, url: a.src };

    // --- Cortinilla
    const setPos = (pct) => {
      state.pos = Math.min(100, Math.max(0, pct));
      layerA.style.clipPath = `inset(0 ${100 - state.pos}% 0 0)`;
      handle.style.left = `${state.pos}%`;
    };
    setPos(50);
    let dragging = false;
    const fromEvent = (e) => {
      const r = view.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
    };
    view.addEventListener('pointerdown', (e) => { dragging = true; view.setPointerCapture(e.pointerId); setPos(fromEvent(e).x); });
    view.addEventListener('pointerup', () => (dragging = false));
    view.addEventListener('pointermove', (e) => {
      const p = fromEvent(e);
      if (dragging && state.mode === 'split') setPos(p.x);
      if (state.zoom > 1) zooms.forEach((z) => (z.style.transformOrigin = `${p.x}% ${p.y}%`));
    });

    // --- Sincronización: el original manda y se repite dentro del tramo comprimido
    const sync = (force) => {
      if (force || Math.abs(b.currentTime - a.currentTime) > (a.paused ? 0.01 : 0.12)) b.currentTime = a.currentTime;
    };
    a.addEventListener('timeupdate', () => {
      if (a.currentTime >= state.dur - 0.05) { a.currentTime = 0; sync(true); }
      sync();
      tEl.textContent = fmtTime(a.currentTime);
      seek.value = (a.currentTime / state.dur) * 1000;
      rangeFill(seek);
    });
    a.addEventListener('play', () => { sync(true); b.play(); playBtn.innerHTML = icon.pause; });
    a.addEventListener('pause', () => { b.pause(); sync(true); playBtn.innerHTML = icon.play; });
    a.addEventListener('seeked', () => sync(true));
    seek.addEventListener('input', () => { a.currentTime = (seek.value / 1000) * state.dur; });

    const toggle = () => (a.paused ? a.play() : a.pause());
    const step = (n) => { a.pause(); a.currentTime = Math.min(state.dur, Math.max(0, a.currentTime + n / state.fps)); };
    playBtn.addEventListener('click', toggle);
    root.querySelector('[data-act=back]').addEventListener('click', () => step(-1));
    root.querySelector('[data-act=fwd]').addEventListener('click', () => step(1));
    state.keys = (e) => {
      if (!document.getElementById('tab-lab').classList.contains('active') || ['INPUT', 'SELECT'].includes(e.target.tagName)) return;
      if (e.key === ' ') { e.preventDefault(); toggle(); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    };
    document.addEventListener('keydown', state.keys);

    // --- Modo y zoom
    root.querySelectorAll('.seg').forEach((seg) => seg.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === btn));
      if (seg.dataset.group === 'zoom') {
        state.zoom = Number(btn.dataset.v);
        zooms.forEach((z) => (z.style.transform = `scale(${state.zoom})`));
      } else {
        state.mode = btn.dataset.v;
        view.classList.toggle('diff', state.mode === 'diff');
        layerA.style.visibility = state.mode === 'diff' ? 'hidden' : '';
        view.style.cursor = state.mode === 'diff' ? 'crosshair' : '';
        if (state.mode === 'diff') drawDiff();
      }
    }));

    // --- Diferencia |A − B| × GAIN, a la resolución del comprimido
    const canvas = root.querySelector('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const off = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    function drawDiff() {
      cancelAnimationFrame(state.raf);
      if (state.mode !== 'diff') return;
      const w = Math.min(b.videoWidth || 640, 960);
      const h = Math.round(w * ((b.videoHeight || 360) / (b.videoWidth || 640)));
      if (canvas.width !== w) { canvas.width = off.canvas.width = w; canvas.height = off.canvas.height = h; }
      off.drawImage(a, 0, 0, w, h);
      ctx.drawImage(b, 0, 0, w, h);
      const A = off.getImageData(0, 0, w, h), B = ctx.getImageData(0, 0, w, h);
      const pa = A.data, pb = B.data;
      for (let i = 0; i < pa.length; i += 4) {
        pb[i] = Math.min(255, Math.abs(pa[i] - pb[i]) * GAIN);
        pb[i + 1] = Math.min(255, Math.abs(pa[i + 1] - pb[i + 1]) * GAIN);
        pb[i + 2] = Math.min(255, Math.abs(pa[i + 2] - pb[i + 2]) * GAIN);
      }
      ctx.putImageData(B, 0, 0);
      state.raf = requestAnimationFrame(drawDiff);
    }
  }

  function destroy() {
    if (!state) return;
    cancelAnimationFrame(state.raf);
    document.removeEventListener('keydown', state.keys);
    for (const v of [state.a, state.b]) { v.pause(); v.removeAttribute('src'); v.load(); }
    URL.revokeObjectURL(state.url);
    state = null;
  }

  function reset() { destroy(); showEmpty(); hintEl.textContent = 'Comprime un vídeo para compararlo con el original'; }

  return { open, reset };
}
