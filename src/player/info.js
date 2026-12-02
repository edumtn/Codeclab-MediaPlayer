// ============================================================================
//  INFORMACIÓN TÉCNICA — responsable: Eduardo
// ----------------------------------------------------------------------------
//  Panel al estilo de las «estadísticas para nerds» de YouTube: qué se está
//  reproduciendo y cómo. Datos del contenedor/códec (leídos de las cabeceras
//  del archivo con music-metadata), y datos en vivo del <video>:
//  resolución, fotogramas mostrados y perdidos (getVideoPlaybackQuality),
//  buffer y, en HLS, el nivel de calidad y el ancho de banda.
// ============================================================================
import { CODECS, fmtBytes, fmtNum, fmtTime } from '../ui.js';

export function initInfo(player, engine) {
  const dl = document.getElementById('tech');
  const v = player.video;

  function rows() {
    const item = player.current;
    if (!item) return [['Estado', 'Nada en reproducción']];
    const t = item.tech || {};
    const r = [];
    r.push(['Tipo', { audio: 'Audio', video: 'Vídeo', hls: 'Stream HLS (segmentos)' }[item.media]]);
    if (t.container) r.push(['Contenedor', t.container]);
    if (t.codec) r.push(['Códec', t.codec + (t.lossless ? ' (sin pérdida)' : '')]);
    if (!t.codec && item.metrics?.codec) r.push(['Códec', CODECS[item.metrics.codec]?.long ?? item.metrics.codec]);
    if (item.blob) r.push(['Tamaño', fmtBytes(item.blob.size)]);
    const dur = Number.isFinite(v.duration) ? v.duration : null;
    if (dur) r.push(['Duración', fmtTime(dur)]);
    const br = t.bitrate || (item.blob && dur ? (item.blob.size * 8) / dur : null);
    if (br) r.push(['Bitrate medio', `${Math.round(br / 1000)} kbps`]);
    if (t.sampleRate) r.push(['Muestreo', `${fmtNum(t.sampleRate / 1000)} kHz${t.bitsPerSample ? `, ${t.bitsPerSample} bits` : ''}`]);
    if (t.channels) r.push(['Canales', { 1: 'Mono', 2: 'Estéreo' }[t.channels] ?? `${t.channels}`]);
    if (v.videoWidth) {
      r.push(['Resolución', `${v.videoWidth} × ${v.videoHeight}`]);
      const q = v.getVideoPlaybackQuality?.();
      if (q) r.push(['Fotogramas', `${q.totalVideoFrames} mostrados, ${q.droppedVideoFrames} perdidos`]);
    }
    if (v.buffered.length) r.push(['Buffer', `${fmtNum(Math.max(0, v.buffered.end(v.buffered.length - 1) - v.currentTime))} s por delante`]);
    if (item.hls) {
      const l = item.hls.levels[item.hls.currentLevel];
      if (l) r.push(['Calidad HLS', `${l.height}p, ${Math.round(l.bitrate / 1000)} kbps${l.videoCodec ? ` (${l.videoCodec})` : ''}`]);
      if (item.hls.bandwidthEstimate) r.push(['Ancho de banda', `${Math.round(item.hls.bandwidthEstimate / 1000)} kbps estimados`]);
    }
    if (v.playbackRate !== 1) r.push(['Velocidad', `${fmtNum(v.playbackRate, 2)}×`]);
    if (item.metrics && Number.isFinite(item.metrics.psnr)) r.push(['Calidad frente al original', `PSNR ${fmtNum(item.metrics.psnr)} dB, SSIM ${fmtNum(item.metrics.ssim, 3)}`]);
    if (engine.ctx) r.push(['Salida de audio', `${fmtNum(engine.ctx.sampleRate / 1000)} kHz, latencia ${Math.round((engine.ctx.baseLatency || 0) * 1000)} ms`]);
    if (item.subtitles) r.push(['Subtítulos', `WebVTT, ${(item.subtitles.match(/-->/g) || []).length} intervalos`]);
    if (item.palette) r.push(['Paleta de la carátula (k-means, k = 5)', `<span class="swatches">${item.palette.palette.map((c) => `<i style="background:${c.hex}" title="${c.hex}, ${Math.round(c.weight * 100)} %"></i>`).join('')}</span>`]);
    if (item.lyrics?.length) r.push(['Letra', `LRC, ${item.lyrics.length} líneas sincronizadas`]);
    return r;
  }

  function render() {
    if (dl.closest('[hidden]')) return; // solo si la pestaña está visible
    dl.innerHTML = rows().map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join('');
  }

  setInterval(render, 1000);
  player.on('change', render);
  player.on('update', render);
  return { render };
}
