// ============================================================================
//  VISTA DE MÚSICA Y LETRAS — responsable: Eduardo
// ----------------------------------------------------------------------------
//  Cuando suena un audio, el escenario muestra la carátula (sacada de las
//  etiquetas del archivo), el título, el artista y la letra sincronizada (.lrc)
//  que se va resaltando y desplazando sola. Pulsar una línea salta a ese punto.
//  Debajo, unas barras de espectro animadas con el mismo analizador de audio.
// ============================================================================
import { activeLine } from '../media/text.js';

export function initMusicView(player, engine) {
  const $ = (id) => document.getElementById(id);
  const view = $('music-view'), list = $('lyrics'), empty = $('lyrics-empty');
  const img = $('music-cover'), fallback = $('cover-fallback'), bg = $('music-bg');
  const canvas = $('music-bars'), ctx = canvas.getContext('2d');
  let lines = [], active = -1;

  function show(item) {
    const isAudio = item?.media === 'audio';
    view.hidden = !isAudio;
    if (!isAudio) return;
    $('music-title').textContent = player.title(item);
    $('music-artist').textContent = [item.artist, item.album, item.year].filter(Boolean).join(' — ') || 'Artista desconocido';
    img.hidden = !item.cover;
    fallback.hidden = !!item.cover;
    if (item.cover) img.src = item.cover;
    bg.style.backgroundImage = item.cover ? `url("${item.cover}")` : '';
    renderLyrics(item);
  }

  function renderLyrics(item) {
    lines = item.lyrics || [];
    active = -1;
    list.innerHTML = '';
    empty.hidden = lines.length > 0;
    view.classList.toggle('has-lyrics', lines.length > 0);
    lines.forEach((l, i) => {
      const li = document.createElement('li');
      li.textContent = l.text;
      li.addEventListener('click', (e) => { e.stopPropagation(); player.video.currentTime = l.t; player.video.play(); });
      list.append(li);
      li.dataset.i = i;
    });
    sync();
  }

  function sync() {
    if (!lines.length) return;
    const i = activeLine(lines, player.video.currentTime);
    if (i === active) return;
    list.children[active]?.classList.remove('on');
    active = i;
    const li = list.children[i];
    if (li) {
      li.classList.add('on');
      list.scrollTo({ top: li.offsetTop - list.clientHeight / 2 + li.clientHeight / 2, behavior: 'smooth' });
    }
  }

  player.on('change', show);
  player.on('update', (item) => { if (item === player.current) show(item); });
  player.on('text', (item) => { if (item?.media === 'audio') renderLyrics(item); });
  player.video.addEventListener('timeupdate', sync);
  player.video.addEventListener('seeked', sync);

  // Barras de espectro decorativas en la vista de música
  engine.onReady(() => {
    const data = new Uint8Array(engine.analyser.frequencyBinCount);
    const N = 64;
    (function draw() {
      requestAnimationFrame(draw);
      if (view.hidden) return;
      const W = (canvas.width = canvas.clientWidth * devicePixelRatio);
      const H = (canvas.height = canvas.clientHeight * devicePixelRatio);
      engine.analyser.getByteFrequencyData(data);
      const bw = W / N;
      for (let b = 0; b < N; b++) {
        // reparto logarítmico de los bins (de ~40 Hz a ~16 kHz)
        const i0 = Math.floor(4 * Math.pow(400, b / N)), i1 = Math.max(i0 + 1, Math.floor(4 * Math.pow(400, (b + 1) / N)));
        let max = 0;
        for (let i = i0; i < i1; i++) max = Math.max(max, data[i] || 0);
        const h = Math.max(2, (max / 255) * H);
        ctx.fillStyle = `rgba(231, 233, 238, ${0.15 + (max / 255) * 0.5})`;
        ctx.fillRect(b * bw + 1, H - h, bw - 2, h);
      }
    })();
  });
}
