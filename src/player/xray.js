// ============================================================================
//  RADIOGRAFÍA DEL ARCHIVO (interfaz) — responsable: Eduardo
// ----------------------------------------------------------------------------
//  Muestra cómo está construido y cómo «se comporta» lo que suena:
//   · Vídeo: bitrate a lo largo del tiempo, fotogramas clave, cortes de escena,
//     estructura del GOP (I/P/B) y los momentos más exigentes.
//   · Audio: forma de onda, dinámica, saturación, silencios, estéreo y
//     frecuencia de corte del espectro (huella de la compresión con pérdida).
//  Además dibuja un mapa (onda o bitrate) sobre la barra de progreso.
//  Todo se calcula en el navegador; nada sale del equipo.
// ============================================================================
import { analyzeVideo, chromaOf, LIMIT } from '../analysis/video.js';
import { analyzeAudio, cutoffVerdict } from '../analysis/audio.js';
import { fmtTime, fmtNum, fmtBytes } from '../ui.js';

const C = { I: '#f0a33a', P: '#6fa8f5', B: '#a98bf0', clip: '#e5604f' };

export function initXray(player) {
  const $ = (id) => document.getElementById(id);
  const root = $('xray'), seekMap = $('seek-map'), seekWrap = $('seek');
  const v = player.video;
  let current = null; // { item, data }
  let pending = new Map(); // item.id -> promise

  const isVisible = () => !root.closest('[hidden]');

  // ---------------------------------------------------------------- análisis
  function analyze(item) {
    if (item.xray) return Promise.resolve(item.xray);
    if (!pending.has(item.id)) {
      const job = item.media === 'audio' ? analyzeAudio(item.blob) : analyzeVideo(item.blob);
      pending.set(item.id, job.then((d) => { item.xray = d; return d; }).finally(() => pending.delete(item.id)));
    }
    return pending.get(item.id);
  }

  async function load(item) {
    current = null;
    seekWrap.classList.remove('has-map');
    if (!item) return message('Reproduce algo para ver cómo está construido por dentro.');
    if (item.media === 'hls') return message('Los streams llegan por segmentos desde un servidor: su radiografía está en la sección Streaming (calidad, ancho de banda y buffer en directo).');
    if (!item.blob) return message('No se puede analizar este elemento.');
    if (!item.xray) {
      message(item.media === 'audio'
        ? 'Analizando las muestras de audio…'
        : `Leyendo los paquetes del vídeo${'' }… La primera vez se descarga el motor de análisis (unos 30 MB).`, true);
    }
    try {
      const data = await analyze(item);
      if (player.current !== item) return; // ya suena otra cosa
      current = { item, data };
      seekWrap.classList.add('has-map');
      render();
    } catch (err) {
      console.error(err);
      if (player.current === item) message(`No se ha podido analizar el archivo: ${err.message || err}`);
    }
  }

  function message(text, busy = false) {
    root.innerHTML = `<p class="xray-msg${busy ? ' busy' : ''}">${text}</p>`;
    drawSeekMap();
  }

  // ---------------------------------------------------------------- render
  function render() {
    if (!current) return;
    const d = current.data;
    root.innerHTML = d.kind === 'video' ? videoHTML(d) : audioHTML(d);
    root.querySelectorAll('[data-seek]').forEach((b) => b.addEventListener('click', () => { v.currentTime = Number(b.dataset.seek); v.play(); }));
    const canvas = root.querySelector('.xray-canvas');
    bindChart(canvas, d);
    if (d.kind === 'audio') drawSpectrum(root.querySelector('.spec-canvas'), d);
    drawAll();
  }

  function tile(k, val, note = '') {
    return `<div><dt>${k}</dt><dd>${val}</dd>${note ? `<p>${note}</p>` : ''}</div>`;
  }

  function videoHTML(d) {
    const t = d.types;
    const ratioP = t.P.avg ? t.I.avg / t.P.avg : null, ratioB = t.B.avg ? t.I.avg / t.B.avg : null;
    const gopSecs = d.gop.avg / d.fps;
    const chroma = chromaOf(d.pixFmt);
    const bars = (() => {
      const max = Math.max(...d.firstGop.map((f) => f.size));
      return d.firstGop.map((f) => `<span class="gop-bar t-${f.type}" title="${f.type}: ${fmtBytes(f.size)}"><i style="height:${Math.max(3, Math.round((f.size / max) * 96))}px"></i><b>${f.type}</b></span>`).join('');
    })();
    const share = ['I', 'P', 'B'].map((k) => `<span class="t-${k}" style="flex:${Math.max(0.001, t[k].share)}" title="${k}: ${fmtNum(t[k].share * 100, 0)} %"></span>`).join('');

    let story = `Un fotograma I ocupa de media ${fmtBytes(t.I.avg)}`;
    if (ratioP) story += `, ${fmtNum(ratioP)} veces lo que un P`;
    if (ratioB) story += ` y ${fmtNum(ratioB)} veces lo que un B`;
    story += `. Por eso el códec solo mete un fotograma clave cada ${fmtNum(gopSecs)} s y predice el resto a partir de sus vecinos.`;
    if (!t.B.count && !t.P.count) story = 'Todos los fotogramas son clave: cada imagen se comprime por separado, sin predicción entre fotogramas (como Motion JPEG). Es simple de editar, pero ocupa mucho más.';

    return `
      <div class="xray-head">
        <h4>Bitrate a lo largo del tiempo${d.limited ? ` <small>(primeros ${LIMIT / 60} min)</small>` : ''}</h4>
        <p class="legend"><span class="key" style="background:var(--data)"></span>Bitrate <span class="key tick" style="background:${C.I}"></span>Fotograma clave <span class="key tick" style="background:${C.B}"></span>Cambio de escena</p>
      </div>
      <canvas class="xray-canvas" role="img" aria-label="Gráfica de bitrate; pulsa para saltar a ese momento"></canvas>
      <div class="moments">
        <span class="muted small">Momentos más exigentes para el códec:</span>
        ${d.peaks.map((p) => `<button class="btn small" data-seek="${p.t.toFixed(2)}">${fmtTime(p.t)} · ${kbpsTxt(p.kbps)}</button>`).join('')}
      </div>
      <div class="xray-grid">
        <section class="gop">
          <h4>Estructura del primer GOP</h4>
          <div class="gop-bars" role="img" aria-label="Fotogramas del primer grupo de imágenes, en orden de presentación">${bars}</div>
          <p class="legend"><span class="key" style="background:${C.I}"></span>I: clave <span class="key" style="background:${C.P}"></span>P: predicho <span class="key" style="background:${C.B}"></span>B: bidireccional · Altura = tamaño</p>
          <p class="story">${story}</p>
        </section>
        <dl class="xray-stats">
          ${tile('Códec', `${(d.codec || '').toUpperCase()}${d.profile ? ` ${d.profile}` : ''}`, d.container || '')}
          ${tile('Imagen', `${d.width} × ${d.height}`, chroma ? `Croma ${chroma}${chroma === '4:2:0' ? ': el color va a un cuarto de resolución' : ''}` : '')}
          ${tile('Fotogramas', `${d.frames.toLocaleString('es-ES')} a ${fmtNum(d.fps, d.fps % 1 ? 2 : 0)} fps`, `I ${t.I.count} · P ${t.P.count} · B ${t.B.count}`)}
          ${tile('GOP', `${fmtNum(d.gop.avg, 0)} fotogramas`, `Uno clave cada ${fmtNum(gopSecs)} s${d.gop.min !== d.gop.max ? ` (de ${d.gop.min} a ${d.gop.max})` : ''}`)}
          ${tile('Cortes de escena', d.sceneCuts.length ? `${d.sceneCuts.length} detectados` : 'Ninguno', 'Claves fuera del intervalo regular')}
          ${tile('Bitrate', kbpsTxt(d.avgKbps), `De ${kbpsTxt(d.minKbps)} a ${kbpsTxt(d.maxKbps)}`)}
          <div class="wide"><dt>Dónde van los bytes</dt><dd class="share">${share}</dd><p>I ${fmtNum(t.I.share * 100, 0)} % · P ${fmtNum(t.P.share * 100, 0)} % · B ${fmtNum(t.B.share * 100, 0)} %</p></div>
        </dl>
      </div>`;
  }

  function audioHTML(d) {
    const crestNote = d.crest > 14 ? 'Dinámica amplia, poco comprimida' : d.crest > 9 ? 'Dinámica normal' : 'Muy comprimida: suena fuerte pero plana';
    let stereo = 'Mono';
    if (d.stereo) stereo = d.corr > 0.95 ? 'Prácticamente mono' : d.corr > 0.3 ? 'Estéreo normal' : d.corr >= 0 ? 'Estéreo muy abierto' : 'Canales en desfase';
    const stereoNote = d.stereo ? `Correlación ${fmtNum(d.corr, 2)}${d.corr < 0 ? ': en un altavoz mono se perderán graves' : ''}` : 'Un solo canal';
    return `
      <div class="xray-head">
        <h4>Forma de onda</h4>
        <p class="legend"><span class="key" style="background:var(--dyn, var(--accent))"></span>Nivel RMS <span class="key" style="background:#ffffff55"></span>Pico ${d.clipped ? `<span class="key tick" style="background:${C.clip}"></span>Saturación` : ''}</p>
      </div>
      <canvas class="xray-canvas" role="img" aria-label="Forma de onda; pulsa para saltar a ese momento"></canvas>
      <div class="xray-grid">
        <section class="spec">
          <h4>Espectro medio y frecuencia de corte</h4>
          <canvas class="spec-canvas" role="img" aria-label="Espectro medio del archivo"></canvas>
          <p class="story">${cutoffVerdict(d.cutoff)}</p>
        </section>
        <dl class="xray-stats">
          ${tile('Pico', `${fmtNum(d.peakDb)} dBFS`, d.peakDb > -0.1 ? 'Toca el máximo digital' : `Margen de ${fmtNum(-d.peakDb)} dB`)}
          ${tile('Nivel medio (RMS)', `${fmtNum(d.rmsDb)} dBFS`)}
          ${tile('Factor de cresta', `${fmtNum(d.crest)} dB`, crestNote)}
          ${tile('Rango dinámico', d.dynRange != null ? `${fmtNum(d.dynRange)} dB` : '—', 'Entre los pasajes fuertes y los suaves')}
          ${tile('Saturación', d.clipped ? `${d.clipped.toLocaleString('es-ES')} muestras` : 'Ninguna', d.clipped ? 'Recorte digital: se marca en rojo' : 'Sin recorte digital')}
          ${tile('Silencio', `${fmtNum(d.leadSilence)} s al inicio`, `${fmtNum(d.tailSilence)} s al final`)}
          ${tile('Estéreo', stereo, stereoNote)}
          ${tile('Muestreo', `${fmtNum(d.sampleRate / 1000)} kHz`, `Nyquist: ${fmtNum(d.sampleRate / 2000)} kHz`)}
        </dl>
      </div>`;
  }

  // ---------------------------------------------------------------- gráficas
  function setup(canvas) {
    const dpr = devicePixelRatio;
    const W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    return { ctx, W, H, dpr };
  }

  // Dibuja la serie principal (onda o bitrate) en cualquier canvas
  function drawSeries(canvas, d, { mini = false } = {}) {
    if (!canvas || !canvas.clientWidth) return;
    const { ctx, W, H, dpr } = setup(canvas);
    const dur = d.duration || v.duration || 1;
    const prog = Number.isFinite(v.duration) && v.duration ? v.currentTime / v.duration : 0;
    // Audio: color de la carátula. Vídeo: azul de datos (el ámbar ya marca los fotogramas clave)
    const played = d.kind === 'video' ? '#6fa8f5' : getComputedStyle(document.documentElement).getPropertyValue('--dyn').trim() || '#f0a33a';
    const base = mini ? '#ffffff59' : '#ffffff2e';

    if (d.kind === 'audio') {
      const n = d.peaks.length, mid = H / 2;
      const step = mini ? 2 : 1, bw = (W / n) * step;
      for (let i = 0; i < n; i += step) {
        const x = (i / n) * W, done = i / n < prog;
        if (mini) {
          const h = Math.max(dpr, d.peaks[i] * mid * 0.95);
          ctx.fillStyle = done ? played : base;
          ctx.fillRect(x, mid - h, Math.max(1, bw - dpr * 0.6), h * 2);
        } else {
          const p = d.peaks[i] * mid * 0.95, r = Math.max(dpr / 2, d.rms[i] * mid * 0.95);
          ctx.fillStyle = done ? '#ffffff66' : '#ffffff26';
          ctx.fillRect(x, mid - p, Math.max(1, bw), p * 2);
          ctx.fillStyle = done ? played : withAlpha(played, 0.45);
          ctx.fillRect(x, mid - r, Math.max(1, bw), r * 2);
        }
      }
      if (!mini) {
        ctx.fillStyle = C.clip;
        for (const z of d.clipZones) ctx.fillRect(z * W, 0, Math.max(dpr, 2), H);
        // silencios
        ctx.fillStyle = '#0000004d';
        ctx.fillRect(0, 0, (d.leadSilence / dur) * W, H);
        ctx.fillRect(W - (d.tailSilence / dur) * W, 0, (d.tailSilence / dur) * W, H);
      }
    } else {
      const n = d.kbps.length, max = d.maxKbps * 1.1, pad = mini ? 0 : 14 * dpr;
      const x = (i) => (i / (n - 1)) * W, y = (val) => H - pad - (val / max) * (H - pad - (mini ? 1 : 8 * dpr));
      const split = prog * W;
      for (const [clipX0, clipX1, color] of [[0, split, played], [split, W, base]]) {
        ctx.save();
        ctx.beginPath(); ctx.rect(clipX0, 0, clipX1 - clipX0, H); ctx.clip();
        ctx.beginPath(); ctx.moveTo(0, H - pad);
        d.kbps.forEach((val, i) => ctx.lineTo(x(i), y(val)));
        ctx.lineTo(W, H - pad); ctx.closePath();
        ctx.fillStyle = mini ? color : withAlpha(color, 0.6);
        ctx.fill();
        ctx.restore();
      }
      // marcas de fotogramas clave y cortes de escena
      const tick = (t, col, h) => { ctx.fillStyle = col; ctx.fillRect((t / d.duration) * W - dpr / 2, H - pad - h, Math.max(dpr, 1.5), h); };
      if (d.keyTimes.length < 400) for (const t of d.keyTimes) tick(t, C.I, mini ? H * 0.5 : 8 * dpr);
      for (const t of d.sceneCuts) tick(t, C.B, mini ? H : 14 * dpr);
      if (!mini) {
        ctx.font = `${10 * dpr}px 'IBM Plex Sans', sans-serif`;
        ctx.fillStyle = '#9399a6';
        ctx.fillText(kbpsTxt(d.maxKbps), 4 * dpr, 11 * dpr);
        ctx.fillText('0:00', 2 * dpr, H - 2 * dpr);
        const end = fmtTime(d.duration);
        ctx.fillText(end, W - ctx.measureText(end).width - 2 * dpr, H - 2 * dpr);
        for (const p of d.peaks) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc((p.t / d.duration) * W, y(p.kbps) - 6 * dpr, 3 * dpr, 0, 7); ctx.fill(); }
      }
    }
    if (!mini) { // cursor de reproducción
      ctx.fillStyle = '#fff';
      ctx.fillRect(prog * W - dpr, 0, 2 * dpr, H);
    }
  }

  function drawSpectrum(canvas, d) {
    if (!canvas?.clientWidth) return;
    const { ctx, W, H, dpr } = setup(canvas);
    const { db, hzPerBin } = d.spectrum;
    const nyq = d.sampleRate / 2;
    let max = -Infinity; for (const x of db) if (x > max) max = x;
    const range = 100;
    const X = (f) => (f / nyq) * W, Y = (val) => H - 14 * dpr - ((val - (max - range)) / range) * (H - 18 * dpr);
    ctx.fillStyle = '#ffffff10';
    for (let k = 5000; k < nyq; k += 5000) ctx.fillRect(X(k), 0, dpr, H - 14 * dpr);
    ctx.beginPath(); ctx.moveTo(0, H - 14 * dpr);
    for (let k = 1; k < db.length; k += 2) ctx.lineTo(X(k * hzPerBin), Math.min(H - 14 * dpr, Y(db[k])));
    ctx.lineTo(W, H - 14 * dpr); ctx.closePath();
    ctx.fillStyle = 'rgba(111,168,245,.45)'; ctx.fill();
    ctx.font = `${10 * dpr}px 'IBM Plex Sans', sans-serif`; ctx.fillStyle = '#9399a6';
    for (let k = 5000; k < nyq; k += 5000) ctx.fillText(`${k / 1000}k`, X(k) + 3 * dpr, H - 3 * dpr);
    if (d.cutoff?.status === 'cut') {
      ctx.fillStyle = C.clip;
      ctx.fillRect(X(d.cutoff.freq) - dpr, 0, 2 * dpr, H - 14 * dpr);
      const label = `corte ${fmtNum(d.cutoff.freq / 1000)} kHz`, lx = X(d.cutoff.freq);
      const tw = ctx.measureText(label).width;
      ctx.fillText(label, lx + 6 * dpr + tw > W ? lx - tw - 6 * dpr : lx + 6 * dpr, 12 * dpr);
    }
  }

  function drawSeekMap() {
    if (!current) { const c = seekMap.getContext('2d'); c.clearRect(0, 0, seekMap.width, seekMap.height); return; }
    drawSeries(seekMap, current.data, { mini: true });
  }

  function drawAll() {
    if (!current) return;
    drawSeekMap();
    if (isVisible()) drawSeries(root.querySelector('.xray-canvas'), current.data);
  }

  function bindChart(canvas, d) {
    if (!canvas) return;
    canvas.tabIndex = 0;
    const seekTo = (frac) => { if (Number.isFinite(v.duration)) v.currentTime = Math.min(v.duration - 0.05, Math.max(0, frac * v.duration)); };
    canvas.addEventListener('click', (e) => {
      const r = canvas.getBoundingClientRect();
      seekTo((e.clientX - r.left) / r.width);
    });
    canvas.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault(); e.stopPropagation();
        v.currentTime += e.key === 'ArrowRight' ? 5 : -5;
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      const frac = (e.clientX - r.left) / r.width;
      const t = frac * (d.duration || v.duration || 0);
      let txt = fmtTime(t);
      if (d.kind === 'video') txt += ` · ${kbpsTxt(d.kbps[Math.min(d.kbps.length - 1, Math.floor(frac * d.kbps.length))])}`;
      canvas.title = txt;
    });
  }

  // ---------------------------------------------------------------- eventos
  player.on('change', load);
  player.on('remove', (item) => { if (current?.item === item) load(null); });
  let last = 0;
  v.addEventListener('timeupdate', () => {
    const now = performance.now();
    if (now - last > 200) { last = now; drawAll(); }
  });
  v.addEventListener('seeked', drawAll);
  new ResizeObserver(() => drawAll()).observe(seekMap);
  new ResizeObserver(() => { if (current) { drawAll(); if (current.data.kind === 'audio') drawSpectrum(root.querySelector('.spec-canvas'), current.data); } }).observe(root);

  load(null);
  return { redraw: () => { drawAll(); if (current?.data.kind === 'audio') drawSpectrum(root.querySelector('.spec-canvas'), current.data); } };
}

function kbpsTxt(k) {
  return k >= 1000 ? `${fmtNum(k / 1000)} Mbps` : `${Math.round(k)} kbps`;
}

function withAlpha(hex, a) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
