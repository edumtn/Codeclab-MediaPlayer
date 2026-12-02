// ============================================================================
//  INTEGRACIÓN CON EL SISTEMA — responsable: Eduardo
// ----------------------------------------------------------------------------
//  1) Media Session API (W3C): título, artista, álbum y carátula en los
//     controles del sistema operativo, la pantalla de bloqueo del móvil y las
//     notificaciones; y respuesta a las teclas multimedia del teclado y de los
//     auriculares. Cubre "interacción con otros sistemas Hw/Sw" del enunciado.
//  2) Color dinámico: el acento de la interfaz toma el color de la carátula
//     (ver media/palette.js).
// ============================================================================
import { paletteFromImage } from '../media/palette.js';

const DEFAULT = { accent: '#f0a33a', deep: '#1d2027' };

export function initSession(player) {
  const v = player.video;
  const ms = 'mediaSession' in navigator ? navigator.mediaSession : null;

  async function update(item) {
    applyColor(item);
    if (!ms) return;
    if (!item) { ms.metadata = null; return; }
    const art = item.cover || item.thumb;
    ms.metadata = new MediaMetadata({
      title: player.title(item),
      artist: item.artist || (item.media === 'hls' ? 'Stream HLS' : ''),
      album: item.album || 'CodecLab',
      artwork: art ? [{ src: art, sizes: '512x512' }] : [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
    });
  }

  async function applyColor(item) {
    const root = document.documentElement.style;
    const art = item?.media === 'audio' ? item.cover : null;
    let colors = DEFAULT;
    if (art) {
      try {
        item.palette ||= await paletteFromImage(art);
        if (item.palette) colors = item.palette;
      } catch { /* sin carátula legible: colores por defecto */ }
    }
    if (player.current !== item && item) return;
    root.setProperty('--dyn', colors.accent);
    root.setProperty('--dyn-deep', colors.deep);
  }

  player.on('change', update);
  player.on('update', (item) => { if (item === player.current) update(item); });

  if (!ms) return;
  const handlers = {
    play: () => v.play(),
    pause: () => v.pause(),
    previoustrack: () => player.next(-1),
    nexttrack: () => player.next(1),
    seekbackward: (d) => { v.currentTime = Math.max(0, v.currentTime - (d.seekOffset || 10)); },
    seekforward: (d) => { v.currentTime = Math.min(v.duration || Infinity, v.currentTime + (d.seekOffset || 10)); },
    seekto: (d) => { if (d.fastSeek && 'fastSeek' in v) v.fastSeek(d.seekTime); else v.currentTime = d.seekTime; },
    stop: () => { v.pause(); v.currentTime = 0; },
  };
  for (const [action, fn] of Object.entries(handlers)) {
    try { ms.setActionHandler(action, fn); } catch { /* acción no soportada por este navegador */ }
  }
  v.addEventListener('play', () => (ms.playbackState = 'playing'));
  v.addEventListener('pause', () => (ms.playbackState = 'paused'));
  const syncPos = () => {
    if (!Number.isFinite(v.duration) || !v.duration) return;
    try { ms.setPositionState({ duration: v.duration, playbackRate: v.playbackRate, position: Math.min(v.currentTime, v.duration) }); } catch { /* ignorar */ }
  };
  v.addEventListener('durationchange', syncPos);
  v.addEventListener('seeked', syncPos);
  v.addEventListener('ratechange', syncPos);
  v.addEventListener('play', syncPos);
}
