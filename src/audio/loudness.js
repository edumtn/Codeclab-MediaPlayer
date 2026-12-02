// ============================================================================
//  SONORIDAD (LUFS) SEGÚN ITU-R BS.1770 / EBU R128 — responsable: compañero
// ----------------------------------------------------------------------------
//  A partir de bloques de 100 ms (energía con ponderación K) calcula:
//   · Momentánea (M): ventana de 400 ms.
//   · Corto plazo (S): ventana de 3 s.
//   · Integrada (I): todo lo reproducido, con dos puertas:
//       absoluta −70 LUFS (ignora el silencio) y relativa −10 LU.
//   · Rango de sonoridad (LRA): percentiles 10 y 95 de S (EBU Tech 3342).
//   · Pico real máximo (dBTP).
//  L = −0,691 + 10·log10(Σ energía de los canales)
//  Es la medida en directo (aproximada). El informe de control de calidad usa
//  el filtro ebur128 de ffmpeg sobre el archivo completo.
// ============================================================================
const lufs = (z) => (z > 0 ? -0.691 + 10 * Math.log10(z) : -Infinity);

export class Loudness {
  constructor() { this.reset(); }

  reset() {
    this.blocks = [];     // energía (L+R) de cada bloque de 100 ms
    this.gated = [];      // energía de bloques de 400 ms por encima de −70 LUFS
    this.shortTerm = [];  // valores S (cada 100 ms) para LRA
    this.peak = [0, 0];
    this.tpMax = 0;
    this.m = this.s = this.i = -Infinity;
    this.lra = null;
  }

  push({ ms, peak, tp }) {
    const z = ms[0] + ms[1];
    this.blocks.push(z);
    if (this.blocks.length > 30) this.blocks.shift();
    this.peak = peak;
    this.tpMax = Math.max(this.tpMax, tp[0], tp[1]);

    const avg = (n) => { const b = this.blocks.slice(-n); return b.reduce((a, x) => a + x, 0) / b.length; };
    if (this.blocks.length >= 4) {
      const z400 = avg(4);
      this.m = lufs(z400);
      if (this.m > -70) this.gated.push(z400);
    }
    if (this.blocks.length >= 30) {
      this.s = lufs(avg(30));
      if (this.s > -70) this.shortTerm.push(this.s);
    }
    this.#integrate();
  }

  #integrate() {
    if (!this.gated.length) return;
    const mean = this.gated.reduce((a, x) => a + x, 0) / this.gated.length;
    const rel = lufs(mean) - 10;
    let sum = 0, n = 0;
    for (const z of this.gated) if (lufs(z) > rel) { sum += z; n++; }
    this.i = n ? lufs(sum / n) : -Infinity;
    // LRA cada segundo (es más costoso)
    if (this.shortTerm.length >= 20 && this.shortTerm.length % 10 === 0) {
      const sMean = lufs(this.shortTerm.reduce((a, l) => a + 10 ** ((l + 0.691) / 10), 0) / this.shortTerm.length);
      const v = this.shortTerm.filter((l) => l > sMean - 20).sort((a, b) => a - b);
      if (v.length > 5) this.lra = v[Math.floor(v.length * 0.95) - 1] - v[Math.floor(v.length * 0.1)];
    }
  }
}

export const dbfs = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
