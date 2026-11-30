// ============================================================================
//  VISUALIZACIÓN DE AUDIO (Web Audio API) — responsable: compañero
// ----------------------------------------------------------------------------
//  Ya funciona un espectro de barras básico. Grafo de audio:
//      <video> -> MediaElementSource -> [ecualizador TODO] -> Analyser -> altavoces
//
//  TODO compañero:
//    [ ] Ecualizador de 3–5 bandas con BiquadFilterNode (lowshelf / peaking / highshelf)
//        y sliders en la interfaz
//    [ ] Selector de modo: espectro / forma de onda (getByteTimeDomainData) / espectrograma
//    [ ] Mostrar la frecuencia dominante en Hz (índice * sampleRate / fftSize)
//
//  Nota: createMediaElementSource solo puede llamarse UNA vez por <video>,
//  por eso se crea perezosamente al primer 'play'. Los streams HLS de otro
//  dominio pueden salir en silencio si el servidor no permite CORS.
// ============================================================================

export function initAudioViz(player, canvas) {
  const ctx2d = canvas.getContext('2d');
  let audioCtx, analyser, data;

  player.video.addEventListener('play', () => {
    if (!audioCtx) {
      audioCtx = new AudioContext();
      const source = audioCtx.createMediaElementSource(player.video);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      data = new Uint8Array(analyser.frequencyBinCount);
      source.connect(analyser).connect(audioCtx.destination);
      requestAnimationFrame(draw);
    }
    audioCtx.resume();
  });

  function draw() {
    requestAnimationFrame(draw);
    const W = (canvas.width = canvas.clientWidth * devicePixelRatio);
    const H = (canvas.height = canvas.clientHeight * devicePixelRatio);
    analyser.getByteFrequencyData(data);
    const bw = W / data.length;
    for (let i = 0; i < data.length; i++) {
      const h = (data[i] / 255) * H;
      ctx2d.fillStyle = `hsl(${170 - (i / data.length) * 140}, 80%, 60%)`;
      ctx2d.fillRect(i * bw, H - h, bw - 1, h);
    }
  }
}
