// ============================================================================
//  COLOR DINÁMICO DESDE LA CARÁTULA — responsable: Eduardo
// ----------------------------------------------------------------------------
//  Como Spotify o YouTube Music: la interfaz toma el color de la carátula.
//  Lo calculamos con nuestra propia CUANTIZACIÓN DE COLOR (Tema 1):
//    1. Se reduce la imagen a 48×48 píxeles.
//    2. k-means con k = 5 en el espacio RGB agrupa los píxeles en 5 colores.
//    3. Se elige el grupo con más peso × saturación (el más representativo y
//       vivo) y se ajusta su luminosidad para que contraste con el fondo oscuro.
//  Devuelve la paleta completa (para enseñarla) y el color de acento.
// ============================================================================

const K = 5, ITER = 12, SIZE = 48;

export async function paletteFromImage(url) {
  const img = await loadImage(url);
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, SIZE, SIZE);
  const px = ctx.getImageData(0, 0, SIZE, SIZE).data;
  const pts = [];
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 128) pts.push([px[i], px[i + 1], px[i + 2]]);
  if (!pts.length) return null;

  // Centros iniciales repartidos por luminosidad (determinista: mismo resultado siempre)
  const sorted = [...pts].sort((a, b) => lum(a) - lum(b));
  let centers = Array.from({ length: K }, (_, k) => [...sorted[Math.floor(((k + 0.5) / K) * sorted.length)]]);
  const assign = new Uint8Array(pts.length);
  for (let it = 0; it < ITER; it++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    pts.forEach((p, i) => {
      let best = 0, bd = Infinity;
      centers.forEach((c0, k) => {
        const dd = (p[0] - c0[0]) ** 2 + (p[1] - c0[1]) ** 2 + (p[2] - c0[2]) ** 2;
        if (dd < bd) { bd = dd; best = k; }
      });
      assign[i] = best;
      const s = sums[best]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
    });
    centers = sums.map((s, k) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : centers[k]));
  }
  const counts = new Array(K).fill(0);
  for (const a of assign) counts[a]++;
  const palette = centers.map((c0, k) => ({ rgb: c0.map(Math.round), weight: counts[k] / pts.length }))
    .filter((p) => p.weight > 0).sort((a, b) => b.weight - a.weight);

  const pick = [...palette].sort((a, b) => score(b) - score(a))[0];
  const [h, s] = rgbToHsl(pick.rgb);
  // Acento legible sobre fondo oscuro: saturación mínima 45 %, luminosidad 62 %
  const accent = hslToHex(h, Math.max(s, 0.45), 0.62);
  const deep = hslToHex(h, Math.max(s * 0.8, 0.3), 0.16);
  return { palette: palette.map((p) => ({ hex: rgbToHex(p.rgb), weight: p.weight })), accent, deep };
}

const lum = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;
function score(p) {
  const [, s, l] = rgbToHsl(p.rgb);
  const usable = l > 0.12 && l < 0.92 ? 1 : 0.15; // evita casi-negro y casi-blanco
  return p.weight * (0.25 + s) * usable;
}

function loadImage(url) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = url;
  });
}

function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hslToHex(h, s, l) {
  const f = (n) => {
    const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return rgbToHex([f(0), f(8), f(4)]);
}
const rgbToHex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
