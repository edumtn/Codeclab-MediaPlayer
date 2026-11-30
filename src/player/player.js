// ============================================================================
//  REPRODUCTOR — responsable: Eduardo
// ----------------------------------------------------------------------------
//  Contrato público (lo usan lab.js, hls.js y offline.js; NO cambiar sin avisar):
//    player.add(item)              -> añade a la lista. item = { id, label, src, kind, metrics?, blob? }
//                                      kind: 'file' | 'hls' | 'lab'
//    player.play(item)             -> añade (si no está) y reproduce
//    player.video                  -> el <video> (para visualizadores)
//    player.on('change', fn)       -> fn(item) cada vez que cambia lo que suena
//    player.on('render-item', fn)  -> fn({ item, li, actions }) para añadir botones a un elemento
//    player.setSourceHandler(kind, fn) -> fn(video, item) => limpieza; para fuentes especiales (HLS)
//
//  Ya hecho: controles propios, velocidad, imagen en imagen, pantalla completa,
//            atajos de teclado, arrastrar y soltar archivos.
//  TODO Eduardo:
//    [ ] Subtítulos WebVTT: botón "CC" para cargar un .vtt y añadir <track>
//    [ ] Media Session API (teclas multimedia, controles del sistema y del móvil)
//    [ ] Recordar la posición de reproducción de cada archivo (localStorage)
//    [ ] Modos repetir / aleatorio
// ============================================================================
import { CODECS, fmtTime, fmtBytes, fmtNum, rangeFill, icon } from '../ui.js';

export class Player {
  constructor(video) {
    this.video = video;
    this.items = [];
    this.current = null;
    this.listeners = {};
    this.sourceHandlers = {};
    this.cleanup = null;

    this.stage = document.getElementById('stage');
    this.listEl = document.getElementById('playlist');
    this.badgeEl = document.getElementById('metrics-badge');

    document.querySelectorAll('.file-input').forEach((input) =>
      input.addEventListener('change', (e) => { this.addFiles(e.target.files); e.target.value = ''; }));
    this.#dragAndDrop();
    this.#controls();
    this.#shortcuts();
    video.addEventListener('ended', () => { if (this.items.length > 1) this.next(); });
    this.render();
  }

  on(event, fn) { (this.listeners[event] ||= []).push(fn); }
  emit(event, data) { (this.listeners[event] || []).forEach((fn) => fn(data)); }
  setSourceHandler(kind, fn) { this.sourceHandlers[kind] = fn; }

  addFiles(fileList) {
    const files = [...fileList].filter((f) => /^(video|audio)\//.test(f.type) || /\.(mkv|mov|avi|mp4|webm|mp3|wav|ogg|flac|m4a)$/i.test(f.name));
    files.forEach((f, i) => {
      const item = { id: crypto.randomUUID(), label: f.name, src: URL.createObjectURL(f), kind: 'file', blob: f };
      i === 0 ? this.play(item) : this.add(item);
    });
  }

  add(item) {
    if (!this.items.find((i) => i.id === item.id)) this.items.push(item);
    this.render();
    return item;
  }

  remove(item) {
    this.items = this.items.filter((i) => i.id !== item.id);
    if (this.current?.id === item.id) {
      if (this.cleanup) { this.cleanup(); this.cleanup = null; }
      this.current = null;
      this.video.removeAttribute('src');
      this.video.load();
      this.stage.classList.add('idle');
      this.#setNow(null);
    }
    this.render();
    this.emit('remove', item);
  }

  async play(item) {
    this.add(item);
    if (this.cleanup) { this.cleanup(); this.cleanup = null; }
    this.current = item;
    this.stage.classList.remove('idle');

    const handler = this.sourceHandlers[item.kind];
    if (handler) this.cleanup = await handler(this.video, item);
    else this.video.src = item.src;
    this.video.play().catch(() => {}); // el navegador puede bloquear la reproducción automática

    this.#setNow(item);
    this.render();
    this.emit('change', item);
  }

  next(step = 1) {
    if (!this.items.length) return;
    const idx = this.items.findIndex((i) => i.id === this.current?.id);
    this.play(this.items[(idx + step + this.items.length) % this.items.length]);
  }

  describe(item) {
    if (item.kind === 'lab' && item.metrics) {
      const m = item.metrics;
      return `${CODECS[m.codec].name}, CRF ${m.crf}, ${fmtBytes(m.size)}`;
    }
    if (item.kind === 'hls') return 'Stream HLS';
    return item.blob ? fmtBytes(item.blob.size) : '';
  }

  #setNow(item) {
    document.getElementById('now-title').textContent = item ? item.label : 'Nada en reproducción';
    document.getElementById('now-meta').textContent = item ? this.describe(item) : 'Abre archivos o elige un elemento de la lista';
    const m = item?.metrics;
    this.badgeEl.hidden = !m;
    if (m) {
      this.badgeEl.style.setProperty('--c', CODECS[m.codec].color);
      this.badgeEl.innerHTML = `<b>${CODECS[m.codec].name}</b><span>CRF ${m.crf}</span><span>PSNR ${fmtNum(m.psnr)} dB</span><span>SSIM ${fmtNum(m.ssim, 3)}</span>`;
    }
  }

  render() {
    this.listEl.innerHTML = '';
    document.getElementById('playlist-empty').hidden = this.items.length > 0;
    for (const item of this.items) {
      const li = document.createElement('li');
      li.tabIndex = 0;
      li.classList.toggle('current', item.id === this.current?.id);
      const color = item.kind === 'lab' ? CODECS[item.metrics?.codec]?.color : item.kind === 'hls' ? 'var(--accent)' : '#c8c8c8';
      li.style.setProperty('--c', color);
      li.innerHTML = `<span class="kind"></span><span class="name"></span><span class="item-actions"></span>`;
      const name = li.querySelector('.name');
      name.textContent = item.label;
      name.title = item.label;
      const sub = document.createElement('span');
      sub.className = 'sub';
      sub.textContent = this.describe(item);
      name.append(sub);

      const actions = li.querySelector('.item-actions');
      li.addEventListener('click', () => this.play(item));
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.play(item); });
      this.emit('render-item', { item, li, actions }); // p. ej. offline.js añade "guardar"
      const del = document.createElement('button');
      del.className = 'icon';
      del.innerHTML = icon.remove;
      del.title = del.ariaLabel = 'Quitar de la lista';
      del.addEventListener('click', (e) => { e.stopPropagation(); this.remove(item); });
      actions.append(del);
      this.listEl.append(li);
    }
  }

  // ---------------------------------------------------------------- controles
  #controls() {
    const v = this.video, stage = this.stage;
    const $ = (id) => document.getElementById(id);
    const seek = $('seek-input'), vol = $('c-vol'), mute = $('c-mute');

    const togglePlay = () => (v.paused ? v.play() : v.pause());
    $('c-play').addEventListener('click', togglePlay);
    $('c-next').addEventListener('click', () => this.next(1));
    $('c-prev').addEventListener('click', () => this.next(-1));
    v.addEventListener('click', togglePlay);
    v.addEventListener('dblclick', () => this.toggleFullscreen());
    v.addEventListener('play', () => stage.classList.add('playing'));
    v.addEventListener('pause', () => stage.classList.remove('playing'));

    // Barra de progreso: valor 0..1000 para no depender de la duración
    const updateTime = () => {
      const d = v.duration || 0;
      $('t-cur').textContent = fmtTime(v.currentTime);
      $('t-dur').textContent = Number.isFinite(d) ? fmtTime(d) : 'Directo';
      const p = d ? (v.currentTime / d) * 100 : 0;
      $('seek-fill').style.width = `${p}%`;
      if (!seeking) seek.value = p * 10;
      if (d && v.buffered.length) $('seek-buffer').style.width = `${(v.buffered.end(v.buffered.length - 1) / d) * 100}%`;
    };
    let seeking = false;
    v.addEventListener('timeupdate', updateTime);
    v.addEventListener('durationchange', updateTime);
    v.addEventListener('progress', updateTime);
    seek.addEventListener('input', () => {
      seeking = true;
      if (v.duration) v.currentTime = (seek.value / 1000) * v.duration;
    });
    seek.addEventListener('change', () => (seeking = false));
    $('seek').addEventListener('pointermove', (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      const x = Math.min(Math.max(0, e.clientX - r.left), r.width);
      const tip = $('seek-tip');
      tip.style.left = `${x}px`;
      tip.textContent = fmtTime((x / r.width) * (v.duration || 0));
    });

    // Volumen
    vol.addEventListener('input', () => { v.volume = Number(vol.value); v.muted = v.volume === 0; });
    mute.addEventListener('click', () => (v.muted = !v.muted));
    v.addEventListener('volumechange', () => {
      vol.value = v.muted ? 0 : v.volume;
      rangeFill(vol);
      mute.classList.toggle('muted', v.muted || v.volume === 0);
    });

    $('c-rate').addEventListener('change', (e) => (v.playbackRate = Number(e.target.value)));
    v.addEventListener('loadedmetadata', () => (v.playbackRate = Number($('c-rate').value)));

    const pip = $('c-pip');
    pip.hidden = !document.pictureInPictureEnabled;
    pip.addEventListener('click', () => (document.pictureInPictureElement ? document.exitPictureInPicture() : v.requestPictureInPicture()).catch(() => {}));
    $('c-full').addEventListener('click', () => this.toggleFullscreen());

    // Ocultar los controles tras 2,5 s sin mover el ratón mientras se reproduce
    let hideTimer;
    const wake = () => {
      stage.classList.remove('hide-ui');
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => { if (!v.paused) stage.classList.add('hide-ui'); }, 2500);
    };
    stage.addEventListener('pointermove', wake);
    v.addEventListener('pause', wake);
    v.addEventListener('play', wake);
  }

  toggleFullscreen() {
    document.fullscreenElement ? document.exitFullscreen() : this.stage.requestFullscreen();
  }

  #dragAndDrop() {
    const stage = this.stage;
    const targets = [stage, document.querySelector('.playlist-panel')];
    for (const t of targets) {
      t.addEventListener('dragover', (e) => { e.preventDefault(); stage.classList.add('dragover'); });
      t.addEventListener('dragleave', () => stage.classList.remove('dragover'));
      t.addEventListener('drop', (e) => {
        e.preventDefault();
        stage.classList.remove('dragover');
        this.addFiles(e.dataTransfer.files);
      });
    }
  }

  #shortcuts() {
    document.addEventListener('keydown', (e) => {
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) && e.target.type !== 'range') return;
      if (!document.getElementById('tab-player').classList.contains('active') || !this.current) return;
      const v = this.video;
      switch (e.key) {
        case ' ': e.preventDefault(); v.paused ? v.play() : v.pause(); break;
        case 'ArrowRight': e.preventDefault(); v.currentTime += 5; break;
        case 'ArrowLeft': e.preventDefault(); v.currentTime -= 5; break;
        case 'ArrowUp': e.preventDefault(); v.volume = Math.min(1, v.volume + 0.1); break;
        case 'ArrowDown': e.preventDefault(); v.volume = Math.max(0, v.volume - 0.1); break;
        case 'f': case 'F': this.toggleFullscreen(); break;
        case 'm': case 'M': v.muted = !v.muted; break;
        case 'n': case 'N': this.next(1); break;
        case 'p': case 'P': this.next(-1); break;
        default: return;
      }
      this.stage.dispatchEvent(new PointerEvent('pointermove'));
    });
  }
}
