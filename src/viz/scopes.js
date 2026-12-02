// ============================================================================
//  MONITORES DE VÍDEO (scopes) — responsable: compañero
// ----------------------------------------------------------------------------
//  Los instrumentos de un etalonador (DaVinci Resolve, monitores de forma de
//  onda de televisión), calculados en directo sobre el fotograma visible:
//   · Forma de onda de luminancia: para cada columna de la imagen, a qué altura
//     (0–100 %) está el brillo Y de sus píxeles. Y = 0,2126 R + 0,7152 G + 0,0722 B
//     (BT.709): el ojo es más sensible al verde, por eso pesa más (Tema 1).
//   · Vectorscopio: el color sin el brillo, Cb y Cr (Tema 1, YUV). El ángulo es
//     el tono y la distancia al centro, la saturación. Las casillas marcan los
//     colores puros al 75 % y la línea, el tono de piel.
//   · Histograma RGB y de luminancia.
//   · Cebra: raya sobre el vídeo las zonas a punto de quemarse (Y ≥ 95 %).
//  Nota: el navegador entrega el fotograma ya convertido a RGB de rango completo,
//  así que aquí no se ven los niveles "ilegales" del YUV original; eso lo mide
//  el control de calidad con el filtro signalstats de ffmpeg.
// ============================================================================
import { fmtNum } from '../ui.js';

const SW = 256, SH = 144; // resolución de muestreo
const KR = 0.2126, KB = 0.0722, KG = 1 - KR - KB;

export function initScopes(player) {
  const v = player.video;
  const wrap = document.getElementById('scopes');
  const stage = document.getElementById('stage');
  const overlay = document.getElementById('zebra');
  const cWave = document.getElementById('scope-wave'), cVec = document.getElementById('scope-vec'), cHist = document.getElementById('scope-hist');
  const readout = document.getElementById('scope-read');
  const zebraBtn = document.getElementById('zebra-btn');
  const sample = document.createElement('canvas'); sample.width = SW; sample.height = SH;
  const sctx = sample.getContext('2d', { willReadFrequently: true });
  const mask = document.createElement('canvas'); mask.width = SW; mask.height = SH;
  let zebra = false, last = 0, blocked = false;

  zebraBtn.addEventListener('click', () => {
    zebra = !zebra;
    zebraBtn.setAttribute('aria-pressed', String(zebra));
    overlay.hidden = !zebra;
    update(true);
  });

  player.on('change', (item) => {
    const isVideo = item?.media === 'video' || item?.media === 'hls';
    wrap.hidden = !isVideo;
    if (!isVideo) { overlay.hidden = true; } else overlay.hidden = !zebra;
    blocked = false;
    setTimeout(() => update(true), 300);
  });
  v.addEventListener('seeked', () => update(true));
  v.addEventListener('loadeddata', () => update(true));

  (function loop(t) {
    requestAnimationFrame(loop);
    if (!v.paused && t - last > 90) { last = t; update(); }
  })(0);

  function update(force) {
    if (wrap.hidden || (!force && wrap.closest('[hidden]')) || !v.videoWidth || blocked) return;
    let img;
    try {
      sctx.drawImage(v, 0, 0, SW, SH);
      img = sctx.getImageData(0, 0, SW, SH).data;
    } catch {
      blocked = true;
      readout.textContent = 'Este stream no permite leer sus píxeles (CORS): los monitores no están disponibles.';
      return;
    }
    const wave = new Uint32Array(SW * 101);
    const vec = new Uint32Array(128 * 128);
    const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
    const m = new ImageData(SW, SH);
    let ymin = 255, ymax = 0, ysum = 0, hot = 0, dark = 0;
    for (let i = 0, p = 0; i < img.length; i += 4, p++) {
      const r = img[i], g = img[i + 1], b = img[i + 2];
      const y = KR * r + KG * g + KB * b;
      const yi = Math.round(y);
      ysum += y; if (yi < ymin) ymin = yi; if (yi > ymax) ymax = yi;
      const pct = Math.round((y / 255) * 100);
      wave[pct * SW + (p % SW)]++;
      const cb = (b - y) / 1.8556, cr = (r - y) / 1.5748; // −127..127
      vec[(63 - Math.round(cr / 2)) * 128 + 64 + Math.round(cb / 2)]++;
      hist[0][r]++; hist[1][g]++; hist[2][b]++; hist[3][yi]++;
      if (pct >= 95) { hot++; m.data[i + 3] = 255; }
      if (pct <= 2) dark++;
    }
    const n = SW * SH;
    drawWave(wave);
    drawVec(vec);
    drawHist(hist);
    readout.textContent = `Luminancia: mín. ${fmtNum((ymin / 255) * 100, 0)} %, media ${fmtNum((ysum / n / 255) * 100, 0)} %, máx. ${fmtNum((ymax / 255) * 100, 0)} %. Casi quemado (≥ 95 %): ${fmtNum((hot / n) * 100, 1)} % de la imagen. Negro (≤ 2 %): ${fmtNum((dark / n) * 100, 1)} %.`;
    if (zebra) drawZebra(m);
  }

  function setup(c) {
    const dpr = devicePixelRatio, W = Math.round(c.clientWidth * dpr), H = Math.round(c.clientHeight * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0b0c0f'; ctx.fillRect(0, 0, W, H);
    return { ctx, W, H, dpr };
  }

  function drawWave(wave) {
    const { ctx, W, H, dpr } = setup(cWave);
    const pad = 4 * dpr, ph = H - 2 * pad;
    // graticula 0, 25, 50, 75, 100 % y 95 % (cebra)
    ctx.font = `${9 * dpr}px 'IBM Plex Sans', sans-serif`;
    for (const g of [0, 25, 50, 75, 100]) {
      const y = pad + ph - (g / 100) * ph;
      ctx.fillStyle = '#23262d'; ctx.fillRect(0, y, W, dpr);
      ctx.fillStyle = '#6b7180'; ctx.fillText(`${g}`, 3 * dpr, y - 2 * dpr);
    }
    ctx.fillStyle = 'rgba(229,96,79,0.6)'; ctx.fillRect(0, pad + ph - 0.95 * ph, W, dpr);
    const out = ctx.createImageData(SW, 101);
    let max = 1; for (const c of wave) if (c > max) max = c;
    for (let i = 0; i < wave.length; i++) {
      if (!wave[i]) continue;
      const a = Math.min(1, Math.log1p(wave[i]) / Math.log1p(max) * 1.4);
      const row = 100 - Math.floor(i / SW), col = i % SW, o = (row * SW + col) * 4;
      out.data[o] = 240; out.data[o + 1] = 163; out.data[o + 2] = 58; out.data[o + 3] = Math.round(a * 255);
    }
    const t = document.createElement('canvas'); t.width = SW; t.height = 101; t.getContext('2d').putImageData(out, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(t, 0, pad, W, ph);
  }

  function drawVec(vec) {
    const { ctx, W, H, dpr } = setup(cVec);
    const s = Math.min(W, H) - 8 * dpr, x0 = (W - s) / 2, y0 = (H - s) / 2, cx = W / 2, cy = H / 2;
    ctx.strokeStyle = '#2a2e36'; ctx.lineWidth = dpr;
    ctx.beginPath(); ctx.arc(cx, cy, s / 2, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - s / 2, cy); ctx.lineTo(cx + s / 2, cy); ctx.moveTo(cx, cy - s / 2); ctx.lineTo(cx, cy + s / 2); ctx.stroke();
    // línea de tono de piel: ≈ 123° desde el eje +Cb, entre el rojo y el amarillo
    const ang = (123 * Math.PI) / 180;
    ctx.strokeStyle = 'rgba(240,163,58,0.5)';
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang) * (s / 2), cy - Math.sin(ang) * (s / 2)); ctx.stroke();
    // casillas de los colores puros al 75 %
    ctx.font = `${9 * dpr}px 'IBM Plex Sans', sans-serif`; ctx.textAlign = 'center';
    for (const [name, r, g, b] of [['R', 191, 0, 0], ['Mg', 191, 0, 191], ['B', 0, 0, 191], ['Cy', 0, 191, 191], ['G', 0, 191, 0], ['Yl', 191, 191, 0]]) {
      const y = KR * r + KG * g + KB * b, cb = (b - y) / 1.8556, cr = (r - y) / 1.5748;
      const px = cx + (cb / 127) * (s / 2), py = cy - (cr / 127) * (s / 2);
      ctx.strokeStyle = '#6b7180'; ctx.strokeRect(px - 5 * dpr, py - 5 * dpr, 10 * dpr, 10 * dpr);
      ctx.fillStyle = '#6b7180'; ctx.fillText(name, px, py - 8 * dpr);
    }
    const out = ctx.createImageData(128, 128);
    let max = 1; for (const c of vec) if (c > max) max = c;
    for (let i = 0; i < vec.length; i++) {
      if (!vec[i]) continue;
      const a = Math.min(1, Math.log1p(vec[i]) / Math.log1p(max) * 1.5);
      out.data[i * 4] = 111; out.data[i * 4 + 1] = 168; out.data[i * 4 + 2] = 245; out.data[i * 4 + 3] = Math.round(a * 255);
    }
    const t = document.createElement('canvas'); t.width = 128; t.height = 128; t.getContext('2d').putImageData(out, 0, 0);
    ctx.drawImage(t, x0, y0, s, s);
  }

  function drawHist(hist) {
    const { ctx, W, H, dpr } = setup(cHist);
    const colors = ['rgba(229,96,79,0.55)', 'rgba(93,197,150,0.55)', 'rgba(111,168,245,0.55)', 'rgba(237,238,240,0.8)'];
    let max = 1; for (const h of hist.slice(0, 3)) for (let i = 2; i < 254; i++) if (h[i] > max) max = h[i];
    ctx.globalCompositeOperation = 'lighter';
    hist.forEach((h, c) => {
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let i = 0; i < 256; i++) ctx.lineTo((i / 255) * W, H - Math.min(1, h[i] / max) * (H - 6 * dpr));
      ctx.lineTo(W, H); ctx.closePath();
      if (c < 3) { ctx.fillStyle = colors[c]; ctx.fill(); } else { ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = colors[3]; ctx.lineWidth = dpr; ctx.stroke(); }
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  // Cebra: rayas diagonales sobre las zonas con Y ≥ 95 %
  function drawZebra(m) {
    const r = stage.getBoundingClientRect(), dpr = devicePixelRatio;
    overlay.width = Math.round(r.width * dpr); overlay.height = Math.round(r.height * dpr);
    const ctx = overlay.getContext('2d');
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    // rectángulo real del vídeo dentro del escenario (object-fit: contain)
    const va = v.videoWidth / v.videoHeight, sa = r.width / r.height;
    let w = overlay.width, h = overlay.height, x = 0, y = 0;
    if (va > sa) { h = w / va; y = (overlay.height - h) / 2; } else { w = h * va; x = (overlay.width - w) / 2; }
    mask.getContext('2d').putImageData(m, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(mask, x, y, w, h);
    ctx.globalCompositeOperation = 'source-in';
    const p = document.createElement('canvas'); p.width = p.height = 12 * dpr;
    const pc = p.getContext('2d'); pc.strokeStyle = 'rgba(255,255,255,0.9)'; pc.lineWidth = 3 * dpr;
    pc.beginPath(); pc.moveTo(0, p.height); pc.lineTo(p.width, 0); pc.stroke();
    ctx.fillStyle = ctx.createPattern(p, 'repeat');
    ctx.fillRect(0, 0, overlay.width, overlay.height);
    ctx.globalCompositeOperation = 'source-over';
  }
}
