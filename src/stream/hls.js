// ============================================================================
//  STREAMING ADAPTATIVO (HLS) — responsable: Eduardo
// ----------------------------------------------------------------------------
//  hls.js descarga el vídeo por segmentos y elige la calidad según el ancho de
//  banda (ABR). Pintamos en directo ancho de banda estimado vs. bitrate elegido.
//  Para la demo: abrir DevTools > Network > Throttling "Fast 3G" y ver cómo baja.
//
//  TODO Eduardo:
//    [ ] Añadir a la gráfica el nivel de buffer (video.buffered) como 3ª línea
//    [ ] Lista de streams de ejemplo (select) además del campo de URL
//    [ ] Explicar en la memoria: HLS = .m3u8 (lista) + segmentos .ts/.fmp4 (Tema 4)
// ============================================================================
import Hls from 'hls.js';

export function initStream(player, { onPlay }) {
  const urlEl = document.getElementById('hls-url');
  const levelEl = document.getElementById('hls-level');
  const infoEl = document.getElementById('hls-info');
  const canvas = document.getElementById('hls-chart');
  const ctx = canvas.getContext('2d');

  let hls = null;
  let samples = []; // { t, bw, br } en kbps
  let timer = null;

  player.setSourceHandler('hls', (video, item) => {
    if (!Hls.isSupported()) { video.src = item.src; return null; } // Safari lo soporta nativamente
    hls = new Hls();
    hls.loadSource(item.src);
    hls.attachMedia(video);

    hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
      levelEl.innerHTML = '<option value="-1">Automática (ABR)</option>' +
        data.levels.map((l, i) => `<option value="${i}">${l.height}p · ${(l.bitrate / 1000).toFixed(0)} kbps</option>`).join('');
    });
    hls.on(Hls.Events.LEVEL_SWITCHED, (_, { level }) => {
      const l = hls.levels[level];
      infoEl.textContent = `Reproduciendo ${l.height}p (${(l.bitrate / 1000).toFixed(0)} kbps)`;
    });

    samples = [];
    const t0 = performance.now();
    timer = setInterval(() => {
      if (!hls) return;
      const lvl = hls.levels[hls.currentLevel];
      samples.push({ t: (performance.now() - t0) / 1000, bw: hls.bandwidthEstimate / 1000, br: lvl ? lvl.bitrate / 1000 : 0 });
      if (samples.length > 120) samples.shift();
      draw();
    }, 1000);

    // función de limpieza que el reproductor llama al cambiar de fuente
    return () => { clearInterval(timer); hls.destroy(); hls = null; };
  });

  levelEl.addEventListener('change', () => { if (hls) hls.currentLevel = Number(levelEl.value); });

  document.getElementById('hls-load').addEventListener('click', () => {
    const url = urlEl.value.trim();
    if (!url) return;
    player.play({ id: url, label: url.split('/').pop(), src: url, kind: 'hls' });
    onPlay();
  });

  function draw() {
    const W = (canvas.width = canvas.clientWidth * devicePixelRatio);
    const H = (canvas.height = canvas.clientHeight * devicePixelRatio);
    ctx.clearRect(0, 0, W, H);
    if (samples.length < 2) return;
    const max = Math.max(...samples.map((s) => Math.max(s.bw, s.br))) * 1.1;
    const x = (i) => (i / (samples.length - 1)) * W;
    const y = (v) => H - (v / max) * (H - 20);
    for (const [key, color] of [['bw', '#5eead4'], ['br', '#f59e0b']]) {
      ctx.strokeStyle = color; ctx.lineWidth = 2 * devicePixelRatio; ctx.beginPath();
      samples.forEach((s, i) => (i ? ctx.lineTo(x(i), y(s[key])) : ctx.moveTo(x(i), y(s[key]))));
      ctx.stroke();
    }
    ctx.fillStyle = '#8b93a7'; ctx.font = `${12 * devicePixelRatio}px system-ui`;
    ctx.fillText(`${max.toFixed(0)} kbps`, 6, 14 * devicePixelRatio);
  }
}
