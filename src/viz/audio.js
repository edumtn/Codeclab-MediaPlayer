// ============================================================================
//  VISUALIZACIÓN DE AUDIO (Web Audio API) — responsable: compañero
// ----------------------------------------------------------------------------
//  Ya funciona: espectro en bandas logarítmicas (como las oye el oído).
//  Grafo de audio:
//      <video> -> MediaElementSource -> [ecualizador TODO] -> Analyser -> altavoces
//
//  TODO compañero:
//    [ ] Ecualizador de 3–5 bandas con BiquadFilterNode (lowshelf / peaking / highshelf)
//        y sliders en el panel "Espectro de audio"
//    [ ] Selector de modo: espectro / forma de onda (getByteTimeDomainData)
//    [ ] Mostrar la frecuencia dominante en Hz (índice * sampleRate / fftSize)
//
//  Nota: createMediaElementSource solo puede llamarse UNA vez por <video>,
//  por eso se crea al primer 'play'. Los streams HLS de otro dominio pueden
//  sonar sin espectro si el servidor no permite CORS.
// ============================================================================

const BANDS = 48;

export function initAudioViz(player, canvas) {
  const ctx2d = canvas.getContext('2d');
  const info = document.getElementById('viz-info');
  let audioCtx, analyser, data, edges;

  player.video.addEventListener('play', () => {
    if (!audioCtx) {
      audioCtx = new AudioContext();
      const source = audioCtx.createMediaElementSource(player.video);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.78;
      data = new Uint8Array(analyser.frequencyBinCount);
      source.connect(analyser).connect(audioCtx.destination);

      // Bandas logarítmicas de 40 Hz a 16 kHz
      const hzPerBin = audioCtx.sampleRate / analyser.fftSize;
      edges = Array.from({ length: BANDS + 1 }, (_, i) => Math.round((40 * Math.pow(16000 / 40, i / BANDS)) / hzPerBin));
      info.textContent = `40 Hz – 16 kHz, ${audioCtx.sampleRate / 1000} kHz de muestreo`;
      requestAnimationFrame(draw);
    }
    audioCtx.resume();
  });

  function draw() {
    requestAnimationFrame(draw);
    const W = (canvas.width = canvas.clientWidth * devicePixelRatio);
    const H = (canvas.height = canvas.clientHeight * devicePixelRatio);
    analyser.getByteFrequencyData(data);
    const gap = 3 * devicePixelRatio;
    const bw = W / BANDS;
    for (let b = 0; b < BANDS; b++) {
      let max = 0;
      for (let i = edges[b]; i <= Math.max(edges[b], edges[b + 1] - 1); i++) max = Math.max(max, data[i] || 0);
      const h = Math.max(2 * devicePixelRatio, (max / 255) * H);
      ctx2d.fillStyle = `rgba(76, 196, 214, ${0.35 + (max / 255) * 0.65})`;
      ctx2d.fillRect(b * bw + gap / 2, H - h, bw - gap, h);
    }
  }
}
