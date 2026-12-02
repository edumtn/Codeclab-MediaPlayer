// ============================================================================
//  MOTOR DE AUDIO (Web Audio API) — responsable: compañero
// ----------------------------------------------------------------------------
//  Grafo:  <video> -> MediaElementSource -> 5 × BiquadFilter (ecualizador)
//                  -> AnalyserNode -> altavoces
//          Además, para los medidores:
//           · L/R por separado (ChannelSplitter -> 2 AnalyserNode): estereómetro, picos
//           · Ponderación K de BS.1770 (estantería +4 dB en 1,7 kHz y paso alto en
//             38 Hz) -> AudioWorklet que mide la energía cada 100 ms (LUFS)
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

import workletUrl from './loudness-worklet.js?url&no-inline'; // archivo aparte: los AudioWorklet se cargan por URL
import { Loudness } from './loudness.js';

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
      this.#meters(node);
      this.listeners.forEach((fn) => fn(this));
    }
    this.ctx.resume();
  }

  // Ramas de medida (no alteran lo que se oye)
  #meters(node) {
    const ctx = this.ctx;
    // Siempre 2 canales: un archivo mono se reparte a L y R
    const up = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
    node.connect(up);
    const split = ctx.createChannelSplitter(2);
    up.connect(split);
    this.analyserL = new AnalyserNode(ctx, { fftSize: 2048, smoothingTimeConstant: 0 });
    this.analyserR = new AnalyserNode(ctx, { fftSize: 2048, smoothingTimeConstant: 0 });
    split.connect(this.analyserL, 0);
    split.connect(this.analyserR, 1);

    this.loudness = new Loudness();
    this.blockListeners = [];
    const kShelf = new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 1681.97, gain: 4 });
    const kHigh = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 38.13, Q: 0.5 });
    up.connect(kShelf).connect(kHigh);
    const kSplit = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(4);
    kHigh.connect(kSplit);
    kSplit.connect(merge, 0, 0); kSplit.connect(merge, 1, 1);
    split.connect(merge, 0, 2); split.connect(merge, 1, 3);
    ctx.audioWorklet.addModule(workletUrl).then(() => {
      const meter = new AudioWorkletNode(ctx, 'loudness-meter', {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
        channelCount: 4, channelCountMode: 'explicit', channelInterpretation: 'discrete',
      });
      merge.connect(meter);
      meter.connect(new GainNode(ctx, { gain: 0 })).connect(ctx.destination); // mantiene vivo el nodo sin sonar
      meter.port.onmessage = (e) => {
        if (this.media.paused) return;
        this.loudness.push(e.data);
        this.blockListeners.forEach((fn) => fn(this.loudness));
      };
    }).catch((err) => console.warn('Sin AudioWorklet: no hay medida de LUFS en directo', err));
  }

  onBlock(fn) { this.blockListeners?.push(fn); }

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
