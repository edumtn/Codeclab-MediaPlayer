// ============================================================================
//  AudioWorklet de medida (hilo de audio) — responsable: compañero
// ----------------------------------------------------------------------------
//  Recibe 4 canales: 0-1 = L/R con ponderación K (ITU-R BS.1770),
//  2-3 = L/R sin ponderar. Cada 100 ms envía al hilo principal:
//    ms   -> media de los cuadrados de L y R ponderados (energía para LUFS)
//    peak -> pico de muestra de L y R
//    tp   -> pico real aproximado: sobremuestreo ×4 por interpolación cúbica
//            (Catmull-Rom) para ver los picos ENTRE muestras
// ============================================================================
class LoudnessMeter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.blockLen = Math.round(sampleRate * 0.1);
    this.reset();
    this.hist = [new Float32Array(3), new Float32Array(3)]; // últimas 3 muestras por canal
  }
  reset() {
    this.n = 0;
    this.sq = [0, 0];
    this.peak = [0, 0];
    this.tp = [0, 0];
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || input.length < 4) return true;
    const len = input[0].length;
    for (let i = 0; i < len; i++) {
      for (let c = 0; c < 2; c++) {
        const k = input[c][i];
        this.sq[c] += k * k;
        const x = input[c + 2][i];
        const a = Math.abs(x);
        if (a > this.peak[c]) this.peak[c] = a;
        // interpolación entre h[1] y h[2] usando h[0] y x (Catmull-Rom)
        const h = this.hist[c];
        const p0 = h[0], p1 = h[1], p2 = h[2], p3 = x;
        for (let s = 1; s < 4; s++) {
          const t = s / 4, t2 = t * t, t3 = t2 * t;
          const v = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
          const av = Math.abs(v);
          if (av > this.tp[c]) this.tp[c] = av;
        }
        if (a > this.tp[c]) this.tp[c] = a;
        h[0] = p1; h[1] = p2; h[2] = x;
      }
      if (++this.n >= this.blockLen) {
        this.port.postMessage({ ms: [this.sq[0] / this.n, this.sq[1] / this.n], peak: this.peak.slice(), tp: this.tp.slice() });
        this.reset();
      }
    }
    return true;
  }
}
registerProcessor('loudness-meter', LoudnessMeter);
