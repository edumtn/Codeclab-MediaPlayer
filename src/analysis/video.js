// ============================================================================
//  RADIOGRAFÍA DE VÍDEO — responsable: compañero
// ----------------------------------------------------------------------------
//  A partir de los paquetes del flujo (ffprobe, sin decodificar) reconstruye
//  cómo está construido el vídeo (Tema 4):
//   · Tipo de cada fotograma:
//       I  -> paquete marcado como clave (se decodifica solo, sin referencias)
//       B  -> su tiempo de presentación es ANTERIOR a uno ya recibido: el códec
//             lo envió después porque necesita un fotograma futuro como referencia
//       P  -> el resto (predicho a partir de fotogramas anteriores)
//   · GOP (grupo de imágenes): distancia entre fotogramas clave.
//   · Cuánto ocupa de media cada tipo y qué parte del archivo se lleva cada uno.
//   · Bitrate a lo largo del tiempo y los momentos más exigentes para el códec.
//   · Fotogramas clave fuera del intervalo regular: el codificador los mete
//     al detectar un cambio de escena.
// ============================================================================
import { probeVideo } from '../lab/ffmpeg.js';

export const LIMIT = 600; // se analizan como máximo los primeros 10 minutos

export async function analyzeVideo(blob) {
  const { stream, format, packets } = await probeVideo(blob, { limit: LIMIT });
  if (packets.length < 2) throw new Error('El archivo no tiene un flujo de vídeo analizable.');

  // 1) Tipo de fotograma (en orden de decodificación)
  let maxT = -Infinity;
  const frames = packets.map((p) => {
    let type;
    if (p.key) type = 'I';
    else if (p.t < maxT - 1e-6) type = 'B';
    else type = 'P';
    maxT = Math.max(maxT, p.t);
    return { ...p, type };
  });

  const t0 = frames.reduce((m, f) => Math.min(m, f.t), Infinity); // reduce: Math.min(...) desborda con muchos fotogramas
  for (const f of frames) f.t -= t0;
  const byTime = [...frames].sort((a, b) => a.t - b.t);
  const fps = parseRate(stream.avg_frame_rate) || (byTime.length / (byTime.at(-1).t || 1));
  const duration = byTime.at(-1).t + 1 / fps;
  const totalBytes = frames.reduce((s, f) => s + f.size, 0);

  // 2) Estadísticas por tipo
  const types = {};
  for (const k of ['I', 'P', 'B']) {
    const list = frames.filter((f) => f.type === k);
    const bytes = list.reduce((s, f) => s + f.size, 0);
    types[k] = { count: list.length, bytes, avg: list.length ? bytes / list.length : 0, share: bytes / totalBytes };
  }

  // 3) GOP: fotogramas entre claves (orden de decodificación)
  const keyIdx = frames.map((f, i) => (f.type === 'I' ? i : -1)).filter((i) => i >= 0);
  const gops = keyIdx.slice(1).map((k, i) => k - keyIdx[i]);
  const gopMax = gops.length ? Math.max(...gops) : frames.length;
  const gop = {
    avg: gops.length ? gops.reduce((a, b) => a + b, 0) / gops.length : frames.length,
    min: gops.length ? Math.min(...gops) : frames.length,
    max: gopMax,
  };
  // Claves "adelantadas" respecto al GOP habitual: probables cortes de escena
  const sceneCuts = keyIdx.slice(1).filter((k, i) => k - keyIdx[i] < gopMax * 0.8).map((k) => frames[k].t);

  // Máximo de fotogramas B seguidos (en orden de presentación)
  let maxB = 0, run = 0;
  for (const f of byTime) { run = f.type === 'B' ? run + 1 : 0; if (run > maxB) maxB = run; }

  // 4) Patrón del primer GOP en orden de presentación (máx. 32 fotogramas)
  const firstGop = frames.slice(0, Math.min(keyIdx[1] ?? frames.length, 32)).sort((a, b) => a.t - b.t);

  // 5) Bitrate a lo largo del tiempo (unas 240 columnas)
  const bins = Math.min(240, Math.max(20, Math.round(duration)));
  const binDur = duration / bins;
  const series = new Float64Array(bins);
  for (const f of frames) series[Math.min(bins - 1, Math.floor(f.t / binDur))] += f.size;
  const kbps = Array.from(series, (b) => (b * 8) / binDur / 1000);

  // 6) Momentos más exigentes: 3 picos separados al menos un 8 % de la duración
  const order = kbps.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]);
  const peaks = [];
  for (const [v, i] of order) {
    if (peaks.length === 3) break;
    if (peaks.every((p) => Math.abs(p.i - i) > bins * 0.08)) peaks.push({ i, t: (i + 0.5) * binDur, kbps: v });
  }
  peaks.sort((a, b) => a.t - b.t);

  const avgKbps = (totalBytes * 8) / duration / 1000;
  return {
    kind: 'video',
    limited: (Number(format.duration) || 0) > LIMIT + 1,
    codec: stream.codec_name, codecLong: stream.codec_long_name, profile: stream.profile,
    width: stream.width, height: stream.height, pixFmt: stream.pix_fmt, container: format.format_long_name,
    fps, duration, frames: frames.length, totalBytes, avgKbps,
    maxKbps: Math.max(...kbps), minKbps: Math.min(...kbps),
    types, gop, maxConsecutiveB: maxB, sceneCuts, keyTimes: keyIdx.map((i) => frames[i].t),
    firstGop: firstGop.map((f) => ({ type: f.type, size: f.size })),
    kbps, binDur, peaks,
  };
}

function parseRate(r) {
  if (!r || r === '0/0') return null;
  const [a, b] = r.split('/').map(Number);
  return b ? a / b : a;
}

// Submuestreo de croma a partir del formato de píxel (Tema 1)
export function chromaOf(pixFmt = '') {
  if (/420/.test(pixFmt)) return '4:2:0';
  if (/422/.test(pixFmt)) return '4:2:2';
  if (/444/.test(pixFmt)) return '4:4:4';
  return null;
}
