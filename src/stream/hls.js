// ============================================================================
//  STREAMING ADAPTATIVO (HLS) — responsable: Eduardo
// ----------------------------------------------------------------------------
//  hls.js descarga el vídeo por segmentos y elige la calidad según el ancho de
//  banda (ABR). Pintamos en directo ancho de banda estimado vs. bitrate elegido.
//  Para la demo: DevTools > Network > Throttling "Fast 3G" y ver cómo baja.
//
//  Ya hecho: gráfica, lectura de calidad / ancho de banda / buffer / cambios,
//            streams de ejemplo, avisos de error.
//  TODO Eduardo:
//    [ ] Marcar en la gráfica con una línea vertical cada cambio de calidad
//    [ ] Explicar en la memoria: HLS = .m3u8 (lista) + segmentos .ts/.fmp4 (Tema 4)
// ============================================================================
import Hls from 'hls.js';
import { toast } from '../ui.js';

const kbps = (bps) => (bps >= 1e6 ? `${(bps / 1e6).toFixed(1).replace('.', ',')} Mbps` : `${Math.round(bps / 1e3)} kbps`);

export function initStream(player, { onPlay }) {
  const $ = (id) => document.getElementById(id);
  const urlEl = $('hls-url'), levelEl = $('hls-level');
  const canvas = $('hls-chart');
  const ctx = canvas.getContext('2d');

  let hls = null;
  let samples = []; // { bw, br } en bps
  let switches = 0;
  let timer = null;

  player.setSourceHandler('hls', (video, item) => {
    if (!Hls.isSupported()) { video.src = item.src; return null; } // Safari lo soporta de forma nativa
    hls = new Hls();
    item.hls = hls; // para el panel de información técnica
    hls.loadSource(item.src);
    hls.attachMedia(video);
    samples = [];
    switches = 0;
    $('hls-sw').textContent = '0';

    hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
      levelEl.innerHTML = '<option value="-1">Automática</option>' +
        data.levels.map((l, i) => `<option value="${i}">${l.height}p (${kbps(l.bitrate)})</option>`).join('');
    });
    hls.on(Hls.Events.LEVEL_SWITCHED, (_, { level }) => {
      const l = hls.levels[level];
      $('hls-cur').textContent = `${l.height}p, ${kbps(l.bitrate)}`;
      $('hls-sw').textContent = String(switches++);
    });
    hls.on(Hls.Events.ERROR, (_, data) => {
      if (data.fatal) toast(`No se puede reproducir el stream (${data.details}). Comprueba la dirección y tu conexión.`, { type: 'error' });
    });

    timer = setInterval(() => {
      if (!hls) return;
      const lvl = hls.levels[hls.currentLevel];
      const buf = video.buffered.length ? video.buffered.end(video.buffered.length - 1) - video.currentTime : 0;
      $('hls-bw').textContent = hls.bandwidthEstimate ? kbps(hls.bandwidthEstimate) : '—';
      $('hls-buf').textContent = `${Math.max(0, buf).toFixed(1).replace('.', ',')} s`;
      samples.push({ bw: hls.bandwidthEstimate || 0, br: lvl ? lvl.bitrate : 0 });
      if (samples.length > 120) samples.shift();
      draw();
    }, 1000);

    return () => { clearInterval(timer); hls.destroy(); hls = null; item.hls = null; };
  });

  // Mensaje inicial en la gráfica
  requestAnimationFrame(() => {
    const dpr = devicePixelRatio;
    canvas.width = canvas.clientWidth * dpr; canvas.height = canvas.clientHeight * dpr;
    ctx.font = `${14 * dpr}px 'IBM Plex Sans', sans-serif`;
    ctx.fillStyle = '#9399a6';
    ctx.textAlign = 'center';
    ctx.fillText('Reproduce un stream para ver cómo se adapta la calidad al ancho de banda', canvas.width / 2, canvas.height / 2);
  });

  levelEl.addEventListener('change', () => { if (hls) hls.currentLevel = Number(levelEl.value); });

  $('hls-load').addEventListener('click', () => {
    const url = urlEl.value.trim();
    if (!url) return;
    let label = url.split('/').filter(Boolean).slice(-2).join('/');
    try { label = `${new URL(url).hostname} · ${url.split('/').pop()}`; } catch { /* URL relativa */ }
    player.play({ id: url, label, title: label, src: url, kind: 'hls', media: 'hls' });
    onPlay();
  });

  function draw() {
    const dpr = devicePixelRatio;
    const W = (canvas.width = canvas.clientWidth * dpr);
    const H = (canvas.height = canvas.clientHeight * dpr);
    const pad = { l: 64 * dpr, r: 12 * dpr, t: 14 * dpr, b: 22 * dpr };
    ctx.clearRect(0, 0, W, H);
    const max = Math.max(1, ...samples.map((s) => Math.max(s.bw, s.br))) * 1.15;
    const x = (i) => pad.l + (i / 119) * (W - pad.l - pad.r);
    const y = (v) => H - pad.b - (v / max) * (H - pad.t - pad.b);

    ctx.font = `${11 * dpr}px 'IBM Plex Sans', sans-serif`;
    ctx.fillStyle = '#9399a6';
    ctx.strokeStyle = '#ffffff14';
    ctx.lineWidth = dpr;
    for (let g = 0; g <= 4; g++) {
      const v = (max / 4) * g;
      ctx.beginPath(); ctx.moveTo(pad.l, y(v)); ctx.lineTo(W - pad.r, y(v)); ctx.stroke();
      ctx.fillText(kbps(v), 8 * dpr, y(v) + 4 * dpr);
    }
    ctx.fillText('últimos 2 minutos', pad.l, H - 5 * dpr);

    for (const [key, color] of [['bw', '#6fa8f5'], ['br', '#f0a33a']]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      samples.forEach((s, i) => {
        const px = x(i + 120 - samples.length);
        if (key === 'br' && i) ctx.lineTo(px, y(samples[i - 1][key])); // escalones: la calidad cambia de golpe
        i ? ctx.lineTo(px, y(s[key])) : ctx.moveTo(px, y(s[key]));
      });
      ctx.stroke();
    }
  }
}
