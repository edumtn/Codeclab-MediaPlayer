// ============================================================================
//  CURVA TASA-DISTORSIÓN (Tema 2) — responsable: compañero
// ----------------------------------------------------------------------------
//  Eje X: bitrate en escala logarítmica. Eje Y: PSNR (dB) o SSIM.
//  Cada códec es una serie con su color. Cuanto más arriba y a la izquierda,
//  mejor: más calidad con menos bits. Gráfica SVG hecha a mano, sin librerías.
//
//  Ideas de mejora:
//    [ ] Exportar la gráfica como imagen PNG para la memoria
//    [ ] Tooltip al pasar por un punto con todos los datos de la fila
// ============================================================================
import { CODECS } from '../ui.js';

const W = 760, H = 320;
const P = { l: 52, r: 16, t: 14, b: 40 };

export function renderRD(el, results, metric = 'psnr') {
  const pts = results.filter((r) => Number.isFinite(r[metric]));
  if (!pts.length) {
    el.innerHTML = '<p class="empty">Pulsa «Generar curva» para comprimir el vídeo con cinco niveles de calidad y ver cómo cambia la calidad al bajar el bitrate. Prueba después con otro códec para compararlos.</p>';
    return;
  }

  const xs = pts.map((r) => r.bitrate), ys = pts.map((r) => r[metric]);
  const x0 = Math.log10(Math.min(...xs) / 1.3), x1 = Math.log10(Math.max(...xs) * 1.3);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const span = Math.max(y1 - y0, metric === 'psnr' ? 4 : 0.02);
  y0 -= span * 0.12; y1 += span * 0.12;
  if (metric === 'ssim') y1 = Math.min(1, y1);

  const X = (v) => P.l + ((Math.log10(v) - x0) / (x1 - x0)) * (W - P.l - P.r);
  const Y = (v) => H - P.b - ((v - y0) / (y1 - y0)) * (H - P.t - P.b);

  // Marcas del eje X: 1, 2, 5 × 10^n kbps
  const xt = [];
  for (let e = Math.floor(x0); e <= Math.ceil(x1); e++) for (const m of [1, 2, 5]) {
    const v = m * 10 ** e;
    if (Math.log10(v) >= x0 && Math.log10(v) <= x1) xt.push(v);
  }
  const yt = Array.from({ length: 5 }, (_, i) => y0 + ((y1 - y0) * i) / 4);
  const fmtK = (v) => (v >= 1000 ? `${v / 1000} M` : `${v} k`);
  const fmtY = (v) => (metric === 'psnr' ? v.toFixed(0) : v.toFixed(3)).replace('.', ',');

  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Curva tasa-distorsión">`;
  for (const v of xt) svg += `<line class="grid" x1="${X(v)}" x2="${X(v)}" y1="${P.t}" y2="${H - P.b}"/><text x="${X(v)}" y="${H - P.b + 15}" text-anchor="middle">${fmtK(v)}</text>`;
  for (const v of yt) svg += `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${P.l - 8}" y="${Y(v) + 4}" text-anchor="end">${fmtY(v)}</text>`;
  svg += `<text class="axis-title" x="${(P.l + W - P.r) / 2}" y="${H - 4}" text-anchor="middle">Bitrate (bit/s, escala logarítmica)</text>`;
  svg += `<text class="axis-title" transform="translate(13 ${(P.t + H - P.b) / 2}) rotate(-90)" text-anchor="middle">${metric === 'psnr' ? 'PSNR (dB)' : 'SSIM'}</text>`;

  const codecs = [...new Set(pts.map((r) => r.codec))];
  for (const c of codecs) {
    const s = pts.filter((r) => r.codec === c).sort((a, b) => a.bitrate - b.bitrate);
    const col = CODECS[c].hex;
    svg += `<polyline fill="none" stroke="${col}" stroke-width="2" points="${s.map((r) => `${X(r.bitrate)},${Y(r[metric])}`).join(' ')}"/>`;
    for (const r of s) {
      svg += `<circle cx="${X(r.bitrate)}" cy="${Y(r[metric])}" r="4" fill="${col}" stroke="#262b34" stroke-width="2"><title>${CODECS[c].name}, CRF ${r.crf}: ${Math.round(r.bitrate)} kbps, ${metric.toUpperCase()} ${fmtY(r[metric])}</title></circle>`;
      svg += `<text x="${X(r.bitrate) + 6}" y="${Y(r[metric]) - 7}" style="font-size:10px">${r.crf}</text>`;
    }
  }
  svg += '</svg>';

  const legend = codecs.map((c) => `<span class="codec-tag" style="--c:${CODECS[c].color}">${CODECS[c].long}</span>`).join('');
  el.innerHTML = svg + `<div class="rd-legend">${legend}<span>Los números junto a cada punto son el CRF</span></div>`;
}
