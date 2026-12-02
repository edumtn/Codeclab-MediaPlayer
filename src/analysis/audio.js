// ============================================================================
//  RADIOGRAFÍA DE AUDIO — responsable: compañero
// ----------------------------------------------------------------------------
//  Decodifica el archivo completo con la Web Audio API (decodeAudioData) y
//  mide sobre las muestras PCM (Tema 1, audio digital):
//   · Forma de onda resumida (pico y RMS por tramo) para la barra de progreso.
//   · Pico, nivel RMS y factor de cresta (pico − RMS): cuánta dinámica conserva.
//     Un factor de cresta bajo delata una masterización muy comprimida.
//   · Muestras saturadas (|x| ≥ 0,999): recorte digital.
//   · Silencio al principio y al final (< −50 dBFS).
//   · Correlación entre canales: 1 = mono, 0 = muy abierto, < 0 = desfase.
//   · Espectro medio (FFT propia, ventana de Hann) y FRECUENCIA DE CORTE:
//     los codificadores con pérdida (MP3, AAC) eliminan los agudos por encima
//     de un límite para ahorrar bits (Temas 3 y 4). Un corte brusco en
//     ~16 kHz es típico de MP3 a 128 kbps; un FLAC "de verdad" no lo tiene.
// ============================================================================

const MAX_BYTES = 300e6;
const BUCKETS = 1200;
const FFT_N = 4096;
const WINDOWS = 64;

export async function analyzeAudio(blob) {
  if (blob.size > MAX_BYTES) throw new Error('El archivo es demasiado grande para analizarlo en el navegador.');
  const buf = await blob.arrayBuffer();
  // OfflineAudioContext: decodifica sin necesitar un gesto del usuario ni sonar
  const ctx = new OfflineAudioContext(1, 1, 44100);
  const audio = await ctx.decodeAudioData(buf);
  const sr = audio.sampleRate;
  const L = audio.getChannelData(0);
  const R = audio.numberOfChannels > 1 ? audio.getChannelData(1) : L;
  const n = L.length;

  // 1) Forma de onda resumida + nivel global
  const peaks = new Float32Array(BUCKETS), rms = new Float32Array(BUCKETS);
  const per = Math.max(1, Math.floor(n / BUCKETS));
  let peak = 0, sumSq = 0, clipped = 0, sLL = 0, sRR = 0, sLR = 0;
  const clipZones = [];
  for (let b = 0; b < BUCKETS; b++) {
    let p = 0, s = 0, clipHere = 0;
    const end = Math.min(n, (b + 1) * per);
    for (let i = b * per; i < end; i++) {
      const l = L[i], r = R[i], m = (l + r) / 2;
      const a = Math.abs(m);
      if (a > p) p = a;
      s += m * m;
      if (Math.abs(l) >= 0.999 || Math.abs(r) >= 0.999) clipHere++;
      sLL += l * l; sRR += r * r; sLR += l * r;
    }
    peaks[b] = p;
    rms[b] = Math.sqrt(s / Math.max(1, end - b * per));
    if (p > peak) peak = p;
    sumSq += s;
    clipped += clipHere;
    if (clipHere) clipZones.push(b / BUCKETS);
  }
  const rmsAll = Math.sqrt(sumSq / n);
  const db = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);

  // 2) Silencios al principio y al final (tramos por debajo de −50 dBFS)
  const silent = (b) => db(peaks[b]) < -50;
  let lead = 0; while (lead < BUCKETS && silent(lead)) lead++;
  let tail = 0; while (tail < BUCKETS - lead && silent(BUCKETS - 1 - tail)) tail++;
  const bucketDur = per / sr;

  // 3) Rango dinámico aproximado: diferencia entre los tramos fuertes (p95)
  //    y los suaves (p10) del nivel RMS, sin contar el silencio
  const levels = Array.from(rms).filter((v) => db(v) > -60).map(db).sort((a, b) => a - b);
  const pct = (p) => levels[Math.min(levels.length - 1, Math.floor(p * levels.length))];
  const dynRange = levels.length > 10 ? pct(0.95) - pct(0.1) : null;

  // 4) Correlación estéreo
  const stereo = audio.numberOfChannels > 1;
  const corr = stereo && sLL && sRR ? sLR / Math.sqrt(sLL * sRR) : 1;

  // 5) Espectro medio y frecuencia de corte
  const spectrum = averageSpectrum(L, R, sr);
  const cutoff = detectCutoff(spectrum, sr);

  return {
    kind: 'audio',
    sampleRate: sr, channels: audio.numberOfChannels, duration: audio.duration,
    peaks, rms, peakDb: db(peak), rmsDb: db(rmsAll), crest: db(peak) - db(rmsAll),
    clipped, clipZones, dynRange,
    leadSilence: lead * bucketDur, tailSilence: tail * bucketDur,
    stereo, corr,
    spectrum, cutoff,
  };
}

// --- FFT radix-2 iterativa (in situ) ---------------------------------------
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

// Media de |X(f)|² en WINDOWS ventanas repartidas por la canción, en dB
function averageSpectrum(L, R, sr) {
  const half = FFT_N / 2;
  const acc = new Float64Array(half);
  const hann = Float32Array.from({ length: FFT_N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_N - 1)));
  const usable = L.length - FFT_N;
  if (usable <= 0) return { db: new Float32Array(half), hzPerBin: sr / FFT_N };
  let used = 0;
  for (let w = 0; w < WINDOWS; w++) {
    const start = Math.floor(((w + 0.5) / WINDOWS) * usable);
    const re = new Float64Array(FFT_N), im = new Float64Array(FFT_N);
    let energy = 0;
    for (let i = 0; i < FFT_N; i++) {
      const v = ((L[start + i] + R[start + i]) / 2) * hann[i];
      re[i] = v; energy += v * v;
    }
    if (energy < 1e-9) continue; // ventana en silencio: no aporta
    fft(re, im);
    for (let k = 0; k < half; k++) acc[k] += re[k] * re[k] + im[k] * im[k];
    used++;
  }
  const out = new Float32Array(half);
  for (let k = 0; k < half; k++) out[k] = 10 * Math.log10(acc[k] / Math.max(1, used) + 1e-20);
  return { db: out, hzPerBin: sr / FFT_N };
}

// Busca el último punto donde el espectro sigue "vivo" y comprueba si la caída es brusca
function detectCutoff({ db, hzPerBin }, sr) {
  const nyquist = sr / 2;
  const band = (f0, f1) => {
    const a = Math.max(1, Math.round(f0 / hzPerBin)), b = Math.min(db.length - 1, Math.round(f1 / hzPerBin));
    let s = 0; for (let k = a; k <= b; k++) s += db[k];
    return s / Math.max(1, b - a + 1);
  };
  const ref = band(2000, 8000);
  const floor = band(nyquist * 0.97, nyquist);
  if (ref - floor < 25) return { status: 'full', freq: nyquist }; // sin caída: espectro completo
  if (ref < band(100, 1000) - 55) return { status: 'unknown' };   // casi no hay agudos que medir

  // Suavizado (media de ±250 Hz) y búsqueda desde arriba del primer punto por encima de ref − 45 dB
  const w = Math.max(1, Math.round(250 / hzPerBin));
  const smooth = (k) => { let s = 0, c = 0; for (let j = k - w; j <= k + w; j++) if (j > 0 && j < db.length) { s += db[j]; c++; } return s / c; };
  let k = db.length - 1 - w;
  while (k > 0 && smooth(k) < ref - 45) k--;
  const freq = k * hzPerBin;
  // ¿Caída brusca? Compara 1 kHz por debajo con 1 kHz por encima del corte
  const drop = band(freq - 1500, freq - 500) - band(freq + 500, freq + 1500);
  const sharp = freq < nyquist * 0.95 && drop > 20;
  return { status: sharp ? 'cut' : 'rolloff', freq, drop };
}

// Interpretación del corte para el usuario
export function cutoffVerdict(c) {
  if (!c || c.status === 'unknown') return 'No hay suficiente contenido en agudos para estimar si el archivo pasó por un códec con pérdida.';
  const khz = (c.freq / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 });
  if (c.status === 'full') return `El espectro llega hasta ${khz} kHz sin cortes: compatible con audio sin pérdida o con un códec a tasa muy alta.`;
  if (c.status === 'rolloff') return `Los agudos se apagan de forma gradual hacia ${khz} kHz, como en una grabación natural. No hay señal clara de un códec con pérdida.`;
  let hint = '';
  if (c.freq < 15000) hint = ' Es lo habitual en MP3 por debajo de 128 kbps.';
  else if (c.freq < 17500) hint = ' Es la huella típica de un MP3 a 128 kbps.';
  else if (c.freq < 19800) hint = ' Encaja con MP3/AAC a 192–256 kbps.';
  else hint = ' Encaja con MP3 a 320 kbps o AAC de alta calidad.';
  return `Corte brusco en ${khz} kHz: por encima casi no hay energía. El codificador eliminó esos agudos para ahorrar bits.${hint}`;
}
