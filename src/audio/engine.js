// ============================================================================
//  MOTOR DE AUDIO (Web Audio API) — responsable: compañero
// ----------------------------------------------------------------------------
//  Grafo:  <video> -> MediaElementSource -> 5 × BiquadFilter (ecualizador)
//                  -> AnalyserNode -> altavoces
//
//  Ecualizador de 5 bandas: estantería de graves (lowshelf), tres filtros de
//  pico (peaking) y estantería de agudos (highshelf). Cada banda sube o baja
//  hasta ±12 dB alrededor de su frecuencia central.
//
//  Nota: createMediaElementSource solo puede llamarse UNA vez por <video>, por
//  eso el grafo se crea al primer 'play' y se reutiliza para todo lo que suene.
// ============================================================================

export const BANDS = [
  { f: 60, type: 'lowshelf', label: '60 Hz' },
  { f: 250, type: 'peaking', label: '250 Hz' },
  { f: 1000, type: 'peaking', label: '1 kHz' },
  { f: 4000, type: 'peaking', label: '4 kHz' },
  { f: 12000, type: 'highshelf', label: '12 kHz' },
];

export const PRESETS = {
  Plano: [0, 0, 0, 0, 0],
  Graves: [7, 4, 0, 0, 1],
  Voz: [-3, -1, 3, 4, 1],
  Agudos: [0, 0, 1, 4, 7],
  Rock: [5, 2, -2, 3, 5],
  Clásica: [3, 1, -1, 2, 4],
};

export class AudioEngine {
  constructor(media) {
    this.media = media;
    this.ctx = null;
    this.filters = [];
    this.analyser = null;
    this.gains = [...PRESETS.Plano];
    this.listeners = [];
    media.addEventListener('play', () => this.ensure());
  }

  ensure() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      const source = this.ctx.createMediaElementSource(this.media);
      this.filters = BANDS.map((b, i) => {
        const f = this.ctx.createBiquadFilter();
        f.type = b.type;
        f.frequency.value = b.f;
        f.Q.value = 1.1;
        f.gain.value = this.gains[i];
        return f;
      });
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 4096;
      this.analyser.smoothingTimeConstant = 0.8;
      let node = source;
      for (const f of this.filters) { node.connect(f); node = f; }
      node.connect(this.analyser).connect(this.ctx.destination);
      this.listeners.forEach((fn) => fn(this));
    }
    this.ctx.resume();
  }

  onReady(fn) { this.ctx ? fn(this) : this.listeners.push(fn); }

  setGain(i, db) {
    this.gains[i] = db;
    if (this.filters[i]) this.filters[i].gain.setTargetAtTime(db, this.ctx.currentTime, 0.02);
  }

  // Respuesta en frecuencia combinada (dB) de los 5 filtros, para dibujar la curva
  response(freqs) {
    const out = new Float32Array(freqs.length);
    if (!this.filters.length) {
      // sin contexto aún: aproximación plana con las ganancias
      return out.fill(0);
    }
    const mag = new Float32Array(freqs.length), ph = new Float32Array(freqs.length);
    for (const f of this.filters) {
      f.getFrequencyResponse(freqs, mag, ph);
      for (let i = 0; i < freqs.length; i++) out[i] += 20 * Math.log10(mag[i]);
    }
    return out;
  }
}
