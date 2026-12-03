// ============================================================================
//  AVANZADO: BANCO DE PRUEBAS DE CÓDECS — responsable: compañero
//  (Sección secundaria. Lo que ve el usuario normal es «Guardar sin conexión».)
// ----------------------------------------------------------------------------
//  Flujo: elegir vídeo -> parámetros -> comprimir -> medir PSNR/SSIM ->
//         fila en la tabla + punto en la curva + comparador A/B.
//  "Generar curva" repite la compresión con CRF 18, 23, 28, 33 y 38.
//
//  TODO compañero:
//    [ ] Exportar la tabla de resultados a CSV (para la memoria)
//    [ ] Botón "Cancelar" durante la compresión (ffmpeg.terminate() y volver a cargar)
//    [ ] Mostrar el tiempo de compresión de cada fila (r.ms) como columna
// ============================================================================
import { loadFFmpeg, compress, measure } from './ffmpeg.js';
import { createComparator } from './compare.js';
import { renderRD } from './rdchart.js';
import { CODECS, fmtBytes, fmtNum, rangeFill, toast } from '../ui.js';

const SWEEP = [18, 23, 28, 33, 38];

export function initLab(player, { onPlay }) {
  const $ = (id) => document.getElementById(id);
  const input = $('lab-input'), drop = $('lab-drop');
  const runBtn = $('lab-run'), sweepBtn = $('lab-sweep'), status = $('lab-status');
  const crf = $('lab-crf'), progress = $('lab-progress'), bar = progress.firstElementChild;
  const tbody = document.querySelector('#lab-results tbody');
  const comparator = createComparator($('compare-root'), $('cmp-hint'));
  let file = null, fileDuration = null, busy = false, metric = 'psnr';
  let results = [];

  crf.addEventListener('input', () => ($('lab-crf-val').textContent = crf.value));

  // --- Selección del vídeo (botón o arrastrar)
  const setFile = async (f) => {
    if (!f) return;
    file = f;
    fileDuration = await probeDuration(f);
    drop.classList.add('has-file');
    $('lab-file-name').textContent = f.name;
    $('lab-input-info').textContent = `${fmtBytes(f.size)}${fileDuration ? `, ${Math.round(fileDuration)} s de duración` : ''}`;
    results = [];
    comparator.reset();
    refresh();
  };
  input.addEventListener('change', () => setFile(input.files[0]));
  // Vídeo de ejemplo incluido en la app (public/ejemplos), útil para la demo sin conexión
  $('lab-sample').addEventListener('click', async () => {
    const res = await fetch(`${import.meta.env.BASE_URL}ejemplos/zoom-fractal.mp4`);
    const blob = await res.blob();
    setFile(new File([blob], 'zoom-fractal.mp4', { type: 'video/mp4' }));
  });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('dragover'); setFile(e.dataTransfer.files[0]); });

  $('rd-metric').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    metric = b.dataset.m;
    $('rd-metric').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    renderRD($('rd-chart'), results, metric);
  });

  const params = () => ({
    codec: document.querySelector('input[name=codec]:checked').value,
    crf: Number(crf.value),
    height: Number($('lab-height').value),
    duration: Math.min(Number($('lab-dur').value) || 8, fileDuration || Infinity),
  });

  runBtn.addEventListener('click', () => run([params()]));
  sweepBtn.addEventListener('click', () => run(SWEEP.map((c) => ({ ...params(), crf: c }))));

  async function run(jobs) {
    if (!file || busy) return;
    busy = true;
    refresh();
    progress.hidden = false;
    let last = null;
    try {
      status.textContent = 'Cargando el motor de compresión…';
      await loadFFmpeg();
      for (const [i, p] of jobs.entries()) {
        const tag = jobs.length > 1 ? ` (${i + 1} de ${jobs.length})` : '';
        status.textContent = `Comprimiendo con ${CODECS[p.codec].long}, CRF ${p.crf}${tag}…`;
        const setBar = (x) => (bar.style.width = `${((i + x * 0.8) / jobs.length) * 100}%`);
        setBar(0);
        const { blob, preview, ext, ms, fps } = await compress(file, p, setBar);
        status.textContent = `Midiendo PSNR y SSIM${tag}…`;
        setBar(0.9);
        const { psnr, ssim } = await measure(file, blob, p.duration);

        // Tamaño del tramo equivalente del original, para el ratio de compresión
        const origPart = fileDuration ? file.size * Math.min(1, p.duration / fileDuration) : file.size;
        const label = `${file.name.replace(/\.[^.]+$/, '')} (${CODECS[p.codec].name}, CRF ${p.crf}).${ext}`;
        const r = { ...p, id: crypto.randomUUID(), size: blob.size, bitrate: (blob.size * 8) / p.duration / 1000, ratio: origPart / blob.size, psnr, ssim, ms, fps };
        r.item = { id: r.id, label, src: URL.createObjectURL(preview || blob), kind: 'lab', media: 'video', ext, blob, preview, metrics: { ...p, size: blob.size, psnr, ssim } };
        player.add(r.item);
        results.push(r);
        last = r;
        refresh(last.id);
      }
      bar.style.width = '100%';
      status.textContent = jobs.length > 1
        ? `Curva generada con ${jobs.length} puntos. Los resultados también están en la lista de reproducción.`
        : `Hecho en ${fmtNum(last.ms / 1000)} s. El resultado también está en la lista de reproducción.`;
      comparator.open(file, last);
    } catch (err) {
      console.error(err);
      status.textContent = 'La compresión ha fallado. Prueba con menos segundos o una resolución menor.';
      toast(`Error de ffmpeg: ${err.message || err}`, { type: 'error' });
    } finally {
      busy = false;
      progress.hidden = true;
      refresh(last?.id);
    }
  }

  function refresh(selectedId) {
    runBtn.disabled = sweepBtn.disabled = !file || busy;
    $('results-empty').hidden = results.length > 0;
    tbody.innerHTML = '';
    for (const r of [...results].reverse()) {
      const tr = document.createElement('tr');
      tr.classList.toggle('selected', r.id === selectedId);
      tr.innerHTML = `
        <td><span class="codec-tag" style="--c:${CODECS[r.codec].color}">${CODECS[r.codec].name}</span></td>
        <td class="num">${r.crf}</td><td class="num">${r.height || 'orig.'}</td>
        <td class="num">${fmtBytes(r.size)}</td><td class="num">${Math.round(r.bitrate)} kbps</td>
        <td class="num">${fmtNum(r.ratio)}:1</td><td class="num">${fmtNum(r.psnr, 2)} dB</td><td class="num">${fmtNum(r.ssim, 4)}</td>
        <td><div class="row-actions"><button class="btn" data-a="cmp">Comparar</button><button class="btn" data-a="play">Reproducir</button></div></td>`;
      tr.querySelector('[data-a=cmp]').addEventListener('click', () => { comparator.open(file, r); refresh(r.id); });
      tr.querySelector('[data-a=play]').addEventListener('click', () => { player.play(r.item); onPlay(); });
      tbody.append(tr);
    }
    renderRD($('rd-chart'), results, metric);
  }

  refresh();
}

function probeDuration(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => { resolve(Number.isFinite(v.duration) ? v.duration : null); URL.revokeObjectURL(v.src); };
    v.onerror = () => resolve(null);
    v.src = URL.createObjectURL(file);
  });
}
