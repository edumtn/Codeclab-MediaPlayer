// ============================================================================
//  LABORATORIO DE COMPRESIÓN (interfaz) — responsable: compañero
// ----------------------------------------------------------------------------
//  Flujo: elegir vídeo -> parámetros -> comprimir -> medir PSNR/SSIM ->
//         fila en la tabla -> "Ver" lo manda al reproductor con sus métricas.
//
//  TODO compañero:
//    [ ] Comparador A/B (compare.js) al pulsar "A/B" en una fila
//    [ ] "Barrido de CRF": comprimir con CRF 18, 23, 28, 33, 38 y dibujar
//        tamaño vs PSNR (curva tasa-distorsión, Tema 2). Es el gráfico estrella de la memoria.
//    [ ] Exportar la tabla de resultados a CSV (para la memoria)
//    [ ] Mostrar tiempo de compresión y bitrate resultante (kbps = bytes*8/duración/1000)
// ============================================================================
import { loadFFmpeg, compress, measure } from './ffmpeg.js';
import { openCompare } from './compare.js';

export function initLab(player, { onPlay }) {
  const $ = (id) => document.getElementById(id);
  const input = $('lab-input'), runBtn = $('lab-run'), status = $('lab-status');
  const crf = $('lab-crf'), crfVal = $('lab-crf-val'), progress = $('lab-progress');
  const tbody = document.querySelector('#lab-results tbody');
  let file = null;

  crf.addEventListener('input', () => (crfVal.textContent = crf.value));

  input.addEventListener('change', () => {
    file = input.files[0] || null;
    runBtn.disabled = !file;
    $('lab-input-info').textContent = file ? `${file.name} · ${fmtBytes(file.size)}` : '';
  });

  runBtn.addEventListener('click', async () => {
    if (!file) return;
    const params = {
      codec: $('lab-codec').value,
      crf: Number(crf.value),
      height: Number($('lab-height').value),
      duration: Number($('lab-dur').value),
    };
    runBtn.disabled = true;
    progress.hidden = false; progress.value = 0;
    try {
      status.textContent = 'Cargando motor ffmpeg.wasm…';
      await loadFFmpeg();
      status.textContent = `Comprimiendo con ${params.codec.toUpperCase()}…`;
      const { blob, ext, ms } = await compress(file, params, (p) => (progress.value = p));
      status.textContent = 'Calculando PSNR y SSIM…';
      const { psnr, ssim } = await measure(file, blob, params.duration);

      // Ratio aproximado: tamaño del original proporcional a la duración procesada
      const video = await probeDuration(file);
      const origPart = video ? file.size * Math.min(1, params.duration / video) : file.size;
      const result = { ...params, size: blob.size, ratio: origPart / blob.size, psnr, ssim, ms };
      addRow(result, blob, ext);
      status.textContent = `Listo en ${(ms / 1000).toFixed(1)} s.`;
    } catch (err) {
      console.error(err);
      status.textContent = 'Error: ' + (err.message || err);
    } finally {
      runBtn.disabled = false;
      progress.hidden = true;
    }
  });

  function addRow(r, blob, ext) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${r.codec.toUpperCase()}</td><td>${r.crf}</td><td>${r.height || 'orig.'}</td>
      <td>${fmtBytes(r.size)}</td><td>${r.ratio.toFixed(1)}:1</td>
      <td>${Number.isFinite(r.psnr) ? r.psnr.toFixed(2) : '∞'}</td><td>${r.ssim.toFixed(4)}</td>
      <td><button class="play">Ver</button> <button class="ab">A/B</button></td>`;
    const label = `${file.name.replace(/\.[^.]+$/, '')} · ${r.codec} crf${r.crf}.${ext}`;
    const item = { id: crypto.randomUUID(), label, src: URL.createObjectURL(blob), kind: 'lab', blob, metrics: r };
    const srcFile = file;
    tr.querySelector('.play').addEventListener('click', () => { player.play(item); onPlay(); });
    tr.querySelector('.ab').addEventListener('click', () => openCompare(document.getElementById('compare-root'), srcFile, item));
    tbody.prepend(tr);
  }
}

function probeDuration(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => { resolve(v.duration); URL.revokeObjectURL(v.src); };
    v.onerror = () => resolve(null);
    v.src = URL.createObjectURL(file);
  });
}

export function fmtBytes(b) {
  return b > 1e6 ? `${(b / 1e6).toFixed(2)} MB` : `${(b / 1e3).toFixed(0)} KB`;
}
