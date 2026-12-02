// ============================================================================
//  ECUALIZADOR Y ESPECTRO — responsable: compañero
// ----------------------------------------------------------------------------
//  - Espectro en tiempo real (AnalyserNode) en escala logarítmica de frecuencia,
//    como lo percibe el oído (40 Hz – 16 kHz).
//  - Encima, en blanco, la curva de respuesta del ecualizador calculada con
//    BiquadFilterNode.getFrequencyResponse(): se ve exactamente qué frecuencias
//    sube o baja cada banda.
//  - 5 deslizadores verticales (±12 dB) y ajustes predefinidos.
//
//  Ideas de mejora:
//    [ ] Guardar el ajuste del ecualizador en localStorage
//    [ ] Modo forma de onda (getByteTimeDomainData)
// ============================================================================
import { BANDS, PRESETS } from '../audio/engine.js';
import { rangeFill } from '../ui.js';

const FMIN = 30, FMAX = 18000;

export function initAudioViz(engine, canvas) {
  const ctx = canvas.getContext('2d');
  const bandsEl = document.getElementById('eq-bands');
  const presetEl = document.getElementById('eq-preset');
  const info = document.getElementById('viz-info');

  // --- Deslizadores
  const sliders = BANDS.map((b, i) => {
    const wrap = document.createElement('label');
    wrap.className = 'band';
    wrap.innerHTML = `<output>0 dB</output><input type="range" min="-12" max="12" step="1" value="0" aria-label="Banda de ${b.label}" /><span>${b.label}</span>`;
    const input = wrap.querySelector('input'), out = wrap.querySelector('output');
    input.addEventListener('input', () => {
      engine.setGain(i, Number(input.value));
      out.textContent = `${input.value > 0 ? '+' : ''}${input.value} dB`;
      rangeFill(input);
      presetEl.value = matchPreset();
      drawStatic();
    });
    rangeFill(input);
    bandsEl.append(wrap);
    return { input, out };
  });

  presetEl.innerHTML = Object.keys(PRESETS).map((n) => `<option>${n}</option>`).join('') + '<option value="" hidden>Personalizado</option>';
  presetEl.addEventListener('change', () => {
    PRESETS[presetEl.value]?.forEach((g, i) => {
      sliders[i].input.value = g;
      sliders[i].input.dispatchEvent(new Event('input'));
    });
  });
  const matchPreset = () => Object.keys(PRESETS).find((n) => PRESETS[n].every((g, i) => g === engine.gains[i])) ?? '';

  // --- Dibujo
  const xOf = (f, W) => (Math.log(f / FMIN) / Math.log(FMAX / FMIN)) * W;
  let freqs = null, data = null, running = false;

  function size() {
    canvas.width = canvas.clientWidth * devicePixelRatio;
    canvas.height = canvas.clientHeight * devicePixelRatio;
    const N = 256;
    freqs = new Float32Array(N).map((_, i) => FMIN * Math.pow(FMAX / FMIN, i / (N - 1)));
  }

  function draw(withSpectrum) {
    if (!canvas.clientWidth) return; // pestaña oculta
    if (canvas.width !== canvas.clientWidth * devicePixelRatio) size();
    const W = canvas.width, H = canvas.height, dpr = devicePixelRatio;
    ctx.clearRect(0, 0, W, H);

    // rejilla de frecuencias
    ctx.font = `${10 * dpr}px 'IBM Plex Sans', sans-serif`;
    ctx.fillStyle = '#9399a6';
    ctx.strokeStyle = '#ffffff12';
    ctx.lineWidth = dpr;
    for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
      const x = xOf(f, W);
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H - 14 * dpr); ctx.stroke();
      ctx.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x + 3 * dpr, H - 3 * dpr);
    }
    const mid = (H - 14 * dpr) / 2;
    ctx.strokeStyle = '#ffffff26';
    ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(W, mid); ctx.stroke();

    // espectro (área)
    if (withSpectrum && engine.analyser) {
      engine.analyser.getByteFrequencyData(data);
      const hzPerBin = engine.ctx.sampleRate / engine.analyser.fftSize;
      ctx.beginPath();
      ctx.moveTo(0, H - 14 * dpr);
      for (let px = 0; px <= W; px += 3 * dpr) {
        const f = FMIN * Math.pow(FMAX / FMIN, px / W);
        const v = data[Math.round(f / hzPerBin)] || 0;
        ctx.lineTo(px, H - 14 * dpr - (v / 255) * (H - 20 * dpr));
      }
      ctx.lineTo(W, H - 14 * dpr);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(111,168,245,.75)');
      g.addColorStop(1, 'rgba(111,168,245,.08)');
      ctx.fillStyle = g;
      ctx.fill();
    }

    // curva del ecualizador (±15 dB a toda la altura)
    const resp = engine.response(freqs);
    const approx = !engine.filters.length;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2 * dpr;
    ctx.beginPath();
    freqs.forEach((f, i) => {
      let db = resp[i];
      if (approx) db = approxGain(f);
      const y = mid - (db / 15) * mid;
      i ? ctx.lineTo(xOf(f, W), y) : ctx.moveTo(xOf(f, W), y);
    });
    ctx.stroke();
  }

  // Antes de que exista el AudioContext, una aproximación para dibujar la curva
  function approxGain(f) {
    let db = 0;
    BANDS.forEach((b, i) => {
      const d = Math.log2(f / b.f);
      const g = engine.gains[i];
      if (b.type === 'lowshelf') db += g / (1 + Math.exp(4 * d));
      else if (b.type === 'highshelf') db += g / (1 + Math.exp(-4 * d));
      else db += g * Math.exp(-(d * d) * 1.6);
    });
    return db;
  }

  const drawStatic = () => { if (!running) draw(false); };
  new ResizeObserver(() => { size(); drawStatic(); }).observe(canvas);

  engine.onReady(() => {
    data = new Uint8Array(engine.analyser.frequencyBinCount);
    info.textContent = `Espectro de ${FMIN} Hz a ${FMAX / 1000} kHz con FFT de ${engine.analyser.fftSize} puntos a ${String(engine.ctx.sampleRate / 1000).replace('.', ',')} kHz. La línea blanca es la curva del ecualizador.`;
    running = true;
    (function loop() { requestAnimationFrame(loop); draw(true); })();
  });
}
