// ============================================================================
//  TEXTO SINCRONIZADO — responsable: Eduardo
// ----------------------------------------------------------------------------
//  Subtítulos: SRT y WebVTT. El navegador solo entiende WebVTT, así que el SRT
//  se convierte (cabecera WEBVTT y coma decimal -> punto en los tiempos).
//  Letras: formato LRC, líneas "[mm:ss.xx]texto" usado por los reproductores
//  de música para el karaoke.
// ============================================================================

export const TEXT_EXT = /\.(srt|vtt|lrc)$/i;

export function srtToVtt(srt) {
  const body = srt
    .replace(/^﻿/, '')
    .replace(/\r/g, '')
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  return 'WEBVTT\n\n' + body.trim() + '\n';
}

export function toVtt(text, name) {
  return /\.vtt$/i.test(name) || text.trimStart().startsWith('WEBVTT') ? text : srtToVtt(text);
}

// Devuelve [{ t: segundos, text }] ordenado por tiempo
export function parseLrc(text) {
  const lines = [];
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const stamps = [...raw.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const content = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of stamps) {
      const frac = m[3] ? Number(m[3].padEnd(3, '0')) / 1000 : 0;
      lines.push({ t: Number(m[1]) * 60 + Number(m[2]) + frac, text: content || '♪' });
    }
  }
  return lines.sort((a, b) => a.t - b.t);
}

// Índice de la línea activa para el tiempo t (búsqueda binaria)
export function activeLine(lines, t) {
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].t <= t + 0.05) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

export const baseName = (name) => name.replace(/\.[^.]+$/, '').toLowerCase();
