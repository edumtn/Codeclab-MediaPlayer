// ============================================================================
//  MEDIDORES DE AUDIO (estilo MiniMeters) — responsable: compañero
// ----------------------------------------------------------------------------
//  Seis módulos en tiempo real, cada uno activable:
//   · Espectrograma: tiempo (horizontal) × frecuencia (vertical, log) × nivel (color).
//   · Onda RGB: amplitud en el tiempo, coloreada por bandas (rojo graves < 250 Hz,
//     verde medios, azul agudos > 4 kHz), como la onda RGB de MiniMeters.
//   · Picos y LUFS: picos L/R, sonoridad momentánea, corto plazo, integrada,
//     LRA y pico real (ITU-R BS.1770 / EBU R128, ver audio/loudness.js).
//   · Estereómetro: goniómetro (Lissajous a 45°: vertical = Mid, horizontal =
//     Side) y correlación de fase de −1 a +1.
//   · Espectro con MODELO PSICOACÚSTICO (Tema 4): umbral absoluto de audición y
//     curva de enmascaramiento en bandas críticas (Bark). Lo que queda por
//     debajo se sombrea: es lo que un codificador perceptual (MP3, AAC) podría
//     descartar en ese instante. Además, nota musical de la frecuencia dominante.
//   · Osciloscopio con disparo en el paso por cero que sigue el tono.
// ============================================================================
import { dbfs } from '../audio/loudness.js';
import { fmtNum } from '../ui.js';

const MODULES = [
  { id: 'spectrogram', name: 'Espectrograma', w: 1.3 },
  { id: 'rgb', name: 'Onda RGB', w: 1.3 },
  { id: 'levels', name: 'Picos y LUFS', w: 0.75 },
  { id: 'stereo', name: 'Estereómetro', w: 0.75 },
  { id: 'spectrum', name: 'Espectro', w: 1.9 },
  { id: 'scope', name: 'Osciloscopio', w: 1 },
];
const STORE = 'codeclab.meters';
const NOTES = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
const FMIN = 20, FMAX = 20000;
const BG = '#0b0c0f';

export function initMeters(engine, player) {
  const strip = document.getElementById('meters-strip');
  const chips = document.getElementById('meters-chips');
  let enabled = load();
  const mods = {};

  // ---- construcción
  for (const m of MODULES) {
    const box = document.createElement('div');
    box.className = 'meter';
    box.dataset.id = m.id;
    box.style.flexGrow = m.w;
    box.innerHTML = `<canvas aria-hidden="true"></canvas><span class="meter-label">${m.name}</span><span class="meter-read" aria-live="off"></span>`;
    strip.append(box);
    mods[m.id] = { box, canvas: box.querySelector('canvas'), read: box.querySelector('.meter-read') };

    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = m.name;
    b.setAttribute('aria-pressed', String(enabled.includes(m.id)));
    b.addEventListener('click', () => {
      enabled = enabled.includes(m.id) ? enabled.filter((x) => x !== m.id) : [...enabled, m.id];
      b.setAttribute('aria-pressed', String(enabled.includes(m.id)));
      save();
      layout();
    });
    chips.append(b);
  }
  layout();

  function load() {
    try { const v = JSON.parse(localStorage.getItem(STORE)); if (Array.isArray(v) && v.length) return v; } catch { /* sin almacenamiento */ }
    return MODULES.map((m) => m.id);
  }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(enabled)); } catch { /* ignorar */ } }
  function layout() {
    for (const m of MODULES) mods[m.id].box.hidden = !enabled.includes(m.id);
    strip.classList.toggle('empty', !enabled.length);
  }

  // ---- utilidades de canvas
  function fit(c) {
    const dpr = devicePixelRatio, W = Math.round(c.clientWidth * dpr), H = Math.round(c.clientHeight * dpr);
    if (c.width !== W || c.height !== H) {
      // conservar lo dibujado en los módulos que se desplazan
      const old = c.width && c.height ? (() => { const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; t.getContext('2d').drawImage(c, 0, 0); return t; })() : null;
      c.width = W; c.height = H;
      const ctx = c.getContext('2d');
      ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
      if (old) ctx.drawImage(old, 0, 0, W, H);
    }
    return { ctx: c.getContext('2d'), W, H, dpr };
  }
  const fx = (f, W) => (Math.log(f / FMIN) / Math.log(FMAX / FMIN)) * W;

  // ---- datos por fotograma
  let freq, tdL, tdR, sr, binHz, binBark, ath, lut;
  let peakHold = [{ v: -Infinity, t: 0 }, { v: -Infinity, t: 0 }];
  let corrSmooth = 1, pitch = null;

  engine.onReady(() => {
    sr = engine.ctx.sampleRate;
    freq = new Float32Array(engine.analyser.frequencyBinCount);
    binHz = sr / engine.analyser.fftSize;
    tdL = new Float32Array(engine.analyserL.fftSize);
    tdR = new Float32Array(engine.analyserR.fftSize);
    binBark = Float32Array.from(freq, (_, k) => bark(k * binHz));
    ath = Float32Array.from(freq, (_, k) => athDbfs(Math.max(20, k * binHz)));
    lut = colorLut();
    requestAnimationFrame(frame);
  });
  player.on('change', () => { engine.loudness?.reset(); peakHold = [{ v: -Infinity, t: 0 }, { v: -Infinity, t: 0 }]; });

  function frame() {
    requestAnimationFrame(frame);
    if (strip.closest('[hidden]') || !strip.clientWidth || !engine.analyserL) return;
    const playing = !engine.media.paused;
    engine.analyser.getFloatFrequencyData(freq);
    engine.analyserL.getFloatTimeDomainData(tdL);
    engine.analyserR.getFloatTimeDomainData(tdR);
    if (enabled.includes('spectrum') || enabled.includes('scope')) pitch = detectPitch();
    if (enabled.includes('spectrogram') && playing) drawSpectrogram(mods.spectrogram);
    if (enabled.includes('rgb') && playing) drawRgb(mods.rgb);
    if (enabled.includes('levels')) drawLevels(mods.levels);
    if (enabled.includes('stereo')) drawStereo(mods.stereo);
    if (enabled.includes('spectrum')) drawSpectrum(mods.spectrum);
    if (enabled.includes('scope')) drawScope(mods.scope);
  }

  // ---- 1. Espectrograma
  function drawSpectrogram(m) {
    const { ctx, W, H, dpr } = fit(m.canvas);
    const step = Math.max(1, Math.round(dpr));
    ctx.drawImage(m.canvas, -step, 0);
    const col = ctx.createImageData(step, H);
    for (let y = 0; y < H; y++) {
      const f = FMIN * Math.pow(FMAX / FMIN, 1 - y / H);
      const db = freq[Math.min(freq.length - 1, Math.round(f / binHz))];
      const v = Math.max(0, Math.min(255, Math.round(((db + 100) / 80) * 255)));
      for (let x = 0; x < step; x++) {
        const o = (y * step + x) * 4;
        col.data[o] = lut[v * 3]; col.data[o + 1] = lut[v * 3 + 1]; col.data[o + 2] = lut[v * 3 + 2]; col.data[o + 3] = 255;
      }
    }
    ctx.putImageData(col, W - step, 0);
    m.read.textContent = '';
  }

  // ---- 2. Onda RGB
  function drawRgb(m) {
    const { ctx, W, H, dpr } = fit(m.canvas);
    const step = Math.max(1, Math.round(dpr * 1.5));
    ctx.drawImage(m.canvas, -step, 0);
    ctx.fillStyle = BG; ctx.fillRect(W - step, 0, step, H);
    let p = 0;
    for (let i = 0; i < tdL.length; i++) p = Math.max(p, Math.abs(tdL[i]), Math.abs(tdR[i]));
    const band = (a, b) => { let s = 0; for (let k = Math.round(a / binHz); k < Math.min(freq.length, Math.round(b / binHz)); k++) s += 10 ** (freq[k] / 10); return s; };
    const lo = Math.sqrt(band(20, 250)), mi = Math.sqrt(band(250, 4000)), hi = Math.sqrt(band(4000, 20000));
    const mx = Math.max(lo, mi, hi, 1e-9);
    ctx.fillStyle = `rgb(${Math.round((lo / mx) * 255)}, ${Math.round((mi / mx) * 255)}, ${Math.round((hi / mx) * 255)})`;
    const h = Math.max(dpr, p * H * 0.95);
    ctx.fillRect(W - step, (H - h) / 2, step, h);
  }

  // ---- 3. Picos y LUFS
  function drawLevels(m) {
    const { ctx, W, H, dpr } = fit(m.canvas);
    ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
    const L = engine.loudness;
    const now = performance.now();
    const pk = [0, 1].map((c) => {
      const td = c ? tdR : tdL; let p = 0;
      for (let i = 0; i < td.length; i++) p = Math.max(p, Math.abs(td[i]));
      const d = dbfs(p);
      if (d >= peakHold[c].v || now - peakHold[c].t > 1500) peakHold[c] = { v: d, t: now };
      return d;
    });
    const top = 18 * dpr, bottom = H - 16 * dpr, barW = Math.min(14 * dpr, W / 10);
    const y = (db) => top + (Math.min(0, Math.max(-60, db)) / -60) * (bottom - top);
    const bar = (x, db, color, label) => {
      ctx.fillStyle = '#1a1d23'; ctx.fillRect(x, top, barW, bottom - top);
      if (Number.isFinite(db) && db > -60) {
        const g = ctx.createLinearGradient(0, bottom, 0, top);
        g.addColorStop(0, color); g.addColorStop(0.85, color); g.addColorStop(0.95, '#f0a33a'); g.addColorStop(1, '#e5604f');
        ctx.fillStyle = g; ctx.fillRect(x, y(db), barW, bottom - y(db));
      }
      ctx.fillStyle = '#9399a6'; ctx.font = `${9 * dpr}px 'IBM Plex Sans', sans-serif`; ctx.textAlign = 'center';
      ctx.fillText(label, x + barW / 2, H - 4 * dpr);
    };
    const x0 = 8 * dpr;
    bar(x0, pk[0], '#6fa8f5', 'L');
    bar(x0 + barW + 3 * dpr, pk[1], '#6fa8f5', 'R');
    [0, 1].forEach((c) => { if (Number.isFinite(peakHold[c].v) && peakHold[c].v > -60) { ctx.fillStyle = '#edeef0'; ctx.fillRect(x0 + c * (barW + 3 * dpr), y(peakHold[c].v), barW, 2 * dpr); } });
    bar(x0 + 2 * (barW + 3 * dpr) + 4 * dpr, L?.m ?? -Infinity, '#a98bf0', 'M');
    // marcas −23 (EBU R128) y −14 (streaming)
    const mx = x0 + 2 * (barW + 3 * dpr) + 4 * dpr;
    for (const t of [-23, -14]) { ctx.fillStyle = '#f0a33a'; ctx.fillRect(mx - 3 * dpr, y(t), barW + 6 * dpr, dpr); }
    // lecturas
    const tx = mx + barW + 10 * dpr;
    const rows = [['M', L?.m, 'LUFS'], ['S', L?.s, 'LUFS'], ['I', L?.i, 'LUFS'], ['LRA', L?.lra, 'LU'], ['Pico', L ? dbfs(L.tpMax) : null, 'dBTP']];
    ctx.textAlign = 'left';
    rows.forEach(([k, v, u], i) => {
      const yy = top + 4 * dpr + i * ((bottom - top) / 5);
      ctx.fillStyle = '#9399a6'; ctx.font = `${9 * dpr}px 'IBM Plex Sans', sans-serif`;
      ctx.fillText(`${k} (${u})`, tx, yy + 8 * dpr);
      ctx.fillStyle = k === 'Pico' && v > -1 ? '#e5604f' : '#edeef0';
      ctx.font = `600 ${13 * dpr}px 'IBM Plex Sans', sans-serif`;
      ctx.fillText(v != null && Number.isFinite(v) ? fmtNum(v) : '—', tx, yy + 22 * dpr);
    });
  }

  // ---- 4. Estereómetro
  function drawStereo(m) {
    const { ctx, W, H, dpr } = fit(m.canvas);
    ctx.fillStyle = 'rgba(11,12,15,0.35)'; ctx.fillRect(0, 0, W, H);
    const barH = 14 * dpr, cx = W / 2, cy = (H - barH) / 2 + 6 * dpr, r = Math.min(W, H - barH) * 0.42;
    // guías: L y R en diagonal, M vertical
    ctx.strokeStyle = '#2a2e36'; ctx.lineWidth = dpr;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - r * 0.707, cy - r * 0.707); ctx.lineTo(cx + r * 0.707, cy + r * 0.707);
    ctx.moveTo(cx + r * 0.707, cy - r * 0.707); ctx.lineTo(cx - r * 0.707, cy + r * 0.707); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); ctx.stroke();
    ctx.fillStyle = '#9399a6'; ctx.font = `${9 * dpr}px 'IBM Plex Sans', sans-serif`; ctx.textAlign = 'center';
    ctx.fillText('L', cx - r * 0.78, cy - r * 0.72); ctx.fillText('R', cx + r * 0.78, cy - r * 0.72); ctx.fillText('M', cx, cy - r - 3 * dpr);
    let sLR = 0, sLL = 0, sRR = 0;
    ctx.fillStyle = 'rgba(240,163,58,0.55)';
    for (let i = 0; i < tdL.length; i++) {
      const l = tdL[i], rr = tdR[i];
      sLR += l * rr; sLL += l * l; sRR += rr * rr;
      if (i % 2) continue;
      const x = cx + (rr - l) * 0.7071 * r * 1.4, y = cy - (l + rr) * 0.7071 * r * 1.4;
      ctx.fillRect(x, y, 1.5 * dpr, 1.5 * dpr);
    }
    const corr = sLL > 1e-9 && sRR > 1e-9 ? sLR / Math.sqrt(sLL * sRR) : 1;
    corrSmooth += (corr - corrSmooth) * 0.15;
    // barra de correlación
    const by = H - barH + 3 * dpr, bx = 10 * dpr, bw = W - 20 * dpr;
    ctx.fillStyle = BG; ctx.fillRect(0, H - barH, W, barH);
    ctx.fillStyle = '#1a1d23'; ctx.fillRect(bx, by, bw, 6 * dpr);
    ctx.fillStyle = '#333844'; ctx.fillRect(bx + bw / 2 - dpr / 2, by - 2 * dpr, dpr, 10 * dpr);
    ctx.fillStyle = corrSmooth < 0 ? '#e5604f' : '#5dc596';
    ctx.fillRect(bx + ((corrSmooth + 1) / 2) * bw - 2 * dpr, by - 2 * dpr, 4 * dpr, 10 * dpr);
    m.read.textContent = `Correlación ${fmtNum(corrSmooth, 2)}`;
  }

  // ---- 5. Espectro + modelo psicoacústico + nota
  function drawSpectrum(m) {
    const { ctx, W, H, dpr } = fit(m.canvas);
    ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
    const top = 16 * dpr, bottom = H - 14 * dpr;
    const y = (db) => top + (Math.min(0, Math.max(-100, db)) / -100) * (bottom - top);
    // rejilla
    ctx.fillStyle = '#1e2128';
    for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) ctx.fillRect(fx(f, W), top, dpr, bottom - top);
    ctx.fillStyle = '#6b7180'; ctx.font = `${9 * dpr}px 'IBM Plex Sans', sans-serif`; ctx.textAlign = 'left';
    for (const [f, t] of [[100, '100'], [1000, '1k'], [10000, '10k']]) ctx.fillText(t, fx(f, W) + 3 * dpr, H - 3 * dpr);

    const thr = maskingThreshold();
    // columnas: azul si se oye, gris si queda por debajo del umbral
    let audible = 0, total = 0;
    const cols = Math.round(W / (2 * dpr));
    for (let i = 0; i < cols; i++) {
      const f0 = FMIN * Math.pow(FMAX / FMIN, i / cols), f1 = FMIN * Math.pow(FMAX / FMIN, (i + 1) / cols);
      let db = -Infinity, t = -Infinity;
      for (let k = Math.max(1, Math.floor(f0 / binHz)); k <= Math.min(freq.length - 1, Math.ceil(f1 / binHz)); k++) {
        if (freq[k] > db) { db = freq[k]; t = thr[k]; }
      }
      if (!Number.isFinite(db)) continue;
      const hear = db > t;
      if (f0 < 16000 && db > -100) { total++; if (hear) audible++; }
      const x = (i / cols) * W;
      ctx.fillStyle = hear ? 'rgba(111,168,245,0.85)' : 'rgba(147,153,166,0.28)';
      ctx.fillRect(x, y(db), Math.max(dpr, W / cols - dpr * 0.5), bottom - y(db));
    }
    // curva del umbral (máximo entre umbral absoluto y enmascaramiento)
    ctx.strokeStyle = '#f0a33a'; ctx.lineWidth = 1.5 * dpr; ctx.setLineDash([4 * dpr, 3 * dpr]);
    ctx.beginPath();
    for (let i = 0; i <= cols; i++) {
      const f = FMIN * Math.pow(FMAX / FMIN, i / cols);
      const k = Math.min(freq.length - 1, Math.max(1, Math.round(f / binHz)));
      const yy = y(thr[k]);
      i ? ctx.lineTo((i / cols) * W, yy) : ctx.moveTo(0, yy);
    }
    ctx.stroke(); ctx.setLineDash([]);
    const inaud = total ? 100 - (audible / total) * 100 : 0;
    m.read.textContent = pitch ? `${noteName(pitch.f)} · ${fmtNum(pitch.f)} Hz · ${pitch.cents >= 0 ? '+' : '−'}${Math.abs(pitch.cents)} cents` : '';
    m.label ||= m.box.querySelector('.meter-label');
    m.label.textContent = `Espectro · inaudible ahora: ${fmtNum(inaud, 0)} %`;
  }

  // Umbral por bin en dB: max(umbral absoluto, enmascaramiento por bandas críticas)
  function maskingThreshold() {
    const NB = 25;
    const bandE = new Float64Array(NB), bandN = new Uint16Array(NB);
    for (let k = 1; k < freq.length; k++) {
      const b = Math.min(NB - 1, Math.floor(binBark[k]));
      bandE[b] += 10 ** (freq[k] / 10); bandN[b]++;
    }
    const maskDb = new Float64Array(NB);
    for (let j = 0; j < NB; j++) {
      let sum = 0;
      for (let i = 0; i < NB; i++) {
        if (!bandE[i]) continue;
        const dz = j - i;
        // función de dispersión de Schroeder (dB): más hacia agudos que hacia graves
        const sf = 15.81 + 7.5 * (dz + 0.474) - 17.5 * Math.sqrt(1 + (dz + 0.474) ** 2);
        sum += 10 ** ((10 * Math.log10(bandE[i]) + sf - 12) / 10); // 12 dB: índice de enmascaramiento medio (modelo simplificado)
      }
      maskDb[j] = 10 * Math.log10(sum + 1e-20) - 10 * Math.log10(Math.max(1, bandN[j]));
    }
    const thr = new Float32Array(freq.length);
    for (let k = 0; k < freq.length; k++) thr[k] = Math.max(ath[k], maskDb[Math.min(NB - 1, Math.floor(binBark[k]))]);
    return thr;
  }

  // Frecuencia dominante (40 Hz – 5 kHz) con interpolación parabólica
  function detectPitch() {
    let best = -1, bv = -Infinity;
    for (let k = Math.ceil(40 / binHz); k < Math.min(freq.length - 1, 5000 / binHz); k++) if (freq[k] > bv) { bv = freq[k]; best = k; }
    if (best < 1 || bv < -60) return null;
    const a = freq[best - 1], b = freq[best], c = freq[best + 1];
    const d = (a - c) / (2 * (a - 2 * b + c) || 1);
    const f = (best + (Number.isFinite(d) ? d : 0)) * binHz;
    const midi = 69 + 12 * Math.log2(f / 440);
    const n = Math.round(midi);
    return { f, midi: n, cents: Math.round((midi - n) * 100) };
  }

  // ---- 6. Osciloscopio con disparo
  function drawScope(m) {
    const { ctx, W, H, dpr } = fit(m.canvas);
    ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1e2128'; ctx.fillRect(0, H / 2, W, dpr);
    const n = tdL.length;
    const span = pitch ? Math.max(128, Math.min(n / 2, Math.round((3 * sr) / pitch.f))) : 1024;
    let start = 0;
    for (let i = 1; i < n - span; i++) { const a = (tdL[i - 1] + tdR[i - 1]) / 2, b = (tdL[i] + tdR[i]) / 2; if (a < 0 && b >= 0) { start = i; break; } }
    ctx.strokeStyle = '#5dc596'; ctx.lineWidth = 1.5 * dpr; ctx.beginPath();
    for (let i = 0; i < span; i++) {
      const v = (tdL[start + i] + tdR[start + i]) / 2;
      const x = (i / (span - 1)) * W, yy = H / 2 - v * H * 0.45;
      i ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy);
    }
    ctx.stroke();
    m.read.textContent = pitch ? `Sigue el tono: ${fmtNum((span / sr) * 1000)} ms` : '';
  }
}

// Escala Bark (bandas críticas del oído)
function bark(f) { return 13 * Math.atan(0.00076 * f) + 3.5 * Math.atan((f / 7500) ** 2); }

// Umbral absoluto de audición (Terhardt), en dB SPL, pasado a dBFS suponiendo
// que el nivel máximo digital suena a 96 dB SPL (convención de los modelos MPEG)
function athDbfs(f) {
  const k = f / 1000;
  const spl = 3.64 * k ** -0.8 - 6.5 * Math.exp(-0.6 * (k - 3.3) ** 2) + 1e-3 * k ** 4;
  return Math.min(0, spl - 96);
}

function noteName(f) {
  const midi = Math.round(69 + 12 * Math.log2(f / 440));
  return `${NOTES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

// Mapa de color del espectrograma: negro → índigo → violeta → ámbar → blanco cálido
function colorLut() {
  const stops = [[0, [11, 12, 15]], [0.3, [42, 29, 82]], [0.55, [169, 139, 240]], [0.8, [240, 163, 58]], [1, [255, 244, 214]]];
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let j = 0; while (j < stops.length - 2 && t > stops[j + 1][0]) j++;
    const [t0, c0] = stops[j], [t1, c1] = stops[j + 1], u = (t - t0) / (t1 - t0);
    for (let c = 0; c < 3; c++) lut[i * 3 + c] = c0[c] + (c1[c] - c0[c]) * u;
  }
  return lut;
}
