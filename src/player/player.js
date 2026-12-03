// ============================================================================
//  REPRODUCTOR MULTIMEDIA — responsable: Eduardo
// ----------------------------------------------------------------------------
//  Reproduce música, vídeo y streams con un único <video> (también vale para
//  audio) y gestiona la biblioteca.
//
//  Contrato público (lo usan los demás módulos; NO cambiar sin avisar):
//    player.add(item) / player.play(item) / player.remove(item) / player.update(item)
//      item = { id, label, src, kind, media, blob?, title?, artist?, album?, cover?,
//               thumb?, subtitles?, lyrics?, tech?, metrics?, offline? }
//      kind:  'file' (abierto por el usuario) | 'hls' | 'lab' (Avanzado) | 'copy' (guardado en otra calidad)
//      media: 'audio' | 'video' | 'hls'
//    player.video, player.current
//    player.on('change' | 'update' | 'remove' | 'render-item', fn)
//    player.setSourceHandler(kind, (video, item) => limpieza)
//
//  TODO Eduardo:
//    [ ] Media Session API: carátula y controles en el sistema / pantalla de bloqueo
//    [ ] Recordar la posición de reproducción de cada archivo (localStorage)
// ============================================================================
import { CODECS, fmtTime, fmtBytes, fmtNum, rangeFill, icon, toast } from '../ui.js';
import { isAudioFile, readTags, videoThumbnail } from '../media/metadata.js';
import { TEXT_EXT, toVtt, parseLrc, baseName } from '../media/text.js';

const MEDIA_EXT = /\.(mkv|mov|avi|mp4|m4v|webm|mp3|wav|ogg|oga|opus|flac|m4a|aac|weba)$/i;

export class Player {
  constructor(video) {
    this.video = video;
    this.items = [];
    this.current = null;
    this.filter = 'all';
    this.shuffle = false;
    this.repeat = 'off'; // 'off' | 'all' | 'one'
    this.listeners = {};
    this.sourceHandlers = {};
    this.cleanup = null;
    this.trackUrl = null;

    this.stage = document.getElementById('stage');
    this.listEl = document.getElementById('playlist');
    this.badgeEl = document.getElementById('metrics-badge');

    document.querySelectorAll('.file-input').forEach((input) =>
      input.addEventListener('change', (e) => { this.addFiles(e.target.files); e.target.value = ''; }));
    document.getElementById('text-input').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (f && this.current) await this.attachText(this.current, f);
    });
    document.getElementById('lib-filter').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.filter = b.dataset.f;
      b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      this.render();
    });

    this.#dragAndDrop();
    this.#controls();
    this.#shortcuts();
    video.addEventListener('ended', () => this.#onEnded());
    this.render();
  }

  on(event, fn) { (this.listeners[event] ||= []).push(fn); }
  emit(event, data) { (this.listeners[event] || []).forEach((fn) => fn(data)); }
  setSourceHandler(kind, fn) { this.sourceHandlers[kind] = fn; }

  // ----------------------------------------------------------------- biblioteca
  async addFiles(fileList) {
    const files = [...fileList];
    const media = files.filter((f) => /^(video|audio)\//.test(f.type) || MEDIA_EXT.test(f.name));
    const texts = files.filter((f) => TEXT_EXT.test(f.name));

    const added = media.map((f) => this.add({
      id: crypto.randomUUID(), label: f.name, src: URL.createObjectURL(f), kind: 'file',
      media: isAudioFile(f) ? 'audio' : 'video', blob: f,
    }));
    if (added[0]) this.play(added[0]);

    // Subtítulos y letras: se asocian al archivo con el mismo nombre, o a lo que suena
    for (const t of texts) {
      const target = this.items.find((i) => i.blob?.name && baseName(i.blob.name) === baseName(t.name)) || this.current;
      if (target) await this.attachText(target, t);
      else toast(`No hay nada a lo que asociar «${t.name}». Abre primero la canción o el vídeo.`, { type: 'error' });
    }
    if (!media.length && !texts.length && files.length) toast('Ese tipo de archivo no se puede reproducir.', { type: 'error' });
  }

  async attachText(item, file) {
    const text = await file.text();
    if (/\.lrc$/i.test(file.name)) {
      item.lyrics = parseLrc(text);
      toast(item.lyrics.length ? `Letra añadida a «${this.title(item)}» (${item.lyrics.length} líneas).` : 'El archivo .lrc no tiene líneas con tiempo.', { type: item.lyrics.length ? 'info' : 'error' });
    } else {
      item.subtitles = toVtt(text, file.name);
      item.subsOn = true;
      toast(`Subtítulos añadidos a «${this.title(item)}».`);
    }
    if (item === this.current) this.#applyText();
    this.update(item);
  }

  add(item) {
    if (!this.items.find((i) => i.id === item.id)) {
      this.items.push(item);
      this.#enrich(item);
    }
    this.render();
    return item;
  }

  // Etiquetas, carátula y miniatura (asíncrono, no bloquea la reproducción)
  async #enrich(item) {
    if (!item.blob || item.enriched) return;
    item.enriched = true;
    const tags = await readTags(item.blob);
    if (tags) {
      Object.assign(item, { title: item.title || tags.title, artist: item.artist || tags.artist, album: tags.album, year: tags.year, tech: tags.tech });
      if (tags.cover) item.cover = tags.cover;
    }
    if (item.media === 'video' && !item.thumb) item.thumb = await videoThumbnail(item.src);
    this.update(item);
  }

  update(item) {
    this.render();
    if (item === this.current) this.#setNow(item);
    this.emit('update', item);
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
      this.emit('change', null);
    }
    this.render();
    this.emit('remove', item);
    toast(`«${this.title(item)}» quitado de la biblioteca.`, {
      action: 'Deshacer', timeout: 6000,
      onAction: () => { this.items.push(item); this.render(); this.emit('restore', item); },
    });
  }

  title(item) { return item.title || item.label.replace(/\.[^.]+$/, ''); }

  describe(item) {
    if (item.metrics) {
      const m = item.metrics;
      return m.preset ? `${m.preset}, ${fmtBytes(m.size)}` : `${CODECS[m.codec]?.name ?? m.codec}, CRF ${m.crf}, ${fmtBytes(m.size)}`;
    }
    if (item.media === 'hls') return 'Stream HLS';
    if (item.media === 'audio') return [item.artist, item.album].filter(Boolean).join(' — ') || (item.blob ? fmtBytes(item.blob.size) : 'Audio');
    return item.blob ? fmtBytes(item.blob.size) : '';
  }

  // --------------------------------------------------------------- reproducción
  async play(item) {
    this.add(item);
    if (this.cleanup) { this.cleanup(); this.cleanup = null; }
    this.current = item;
    this.stage.classList.remove('idle');
    this.stage.classList.toggle('audio-mode', item.media === 'audio');

    const handler = this.sourceHandlers[item.kind];
    if (handler) this.cleanup = await handler(this.video, item);
    else this.video.src = item.src;
    this.#applyText();
    this.video.play().catch(() => {}); // el navegador puede bloquear la reproducción automática

    this.#setNow(item);
    this.render();
    this.emit('change', item);
  }

  #queue() { return this.items.filter((i) => this.#visible(i)); }

  next(step = 1) {
    const q = this.#queue().length ? this.#queue() : this.items;
    if (!q.length) return;
    if (this.shuffle && q.length > 1) {
      let pick;
      do pick = q[Math.floor(Math.random() * q.length)]; while (pick.id === this.current?.id);
      return this.play(pick);
    }
    const idx = q.findIndex((i) => i.id === this.current?.id);
    this.play(q[(idx + step + q.length) % q.length]);
  }

  #onEnded() {
    if (this.repeat === 'one') { this.video.currentTime = 0; this.video.play(); return; }
    const q = this.#queue();
    const last = q.findIndex((i) => i.id === this.current?.id) === q.length - 1;
    if (q.length > 1 && (!last || this.repeat === 'all' || this.shuffle)) this.next();
    else if (q.length === 1 && this.repeat === 'all') { this.video.currentTime = 0; this.video.play(); }
  }

  // Subtítulos como <track> WebVTT
  #applyText() {
    this.video.querySelectorAll('track').forEach((t) => t.remove());
    if (this.trackUrl) URL.revokeObjectURL(this.trackUrl);
    this.trackUrl = null;
    const item = this.current;
    const cc = document.getElementById('c-cc');
    cc.disabled = !item?.subtitles;
    if (item?.subtitles) {
      this.trackUrl = URL.createObjectURL(new Blob([item.subtitles], { type: 'text/vtt' }));
      const track = Object.assign(document.createElement('track'), { kind: 'subtitles', label: 'Subtítulos', srclang: 'es', src: this.trackUrl });
      this.video.append(track);
      track.track.mode = item.subsOn ? 'showing' : 'hidden';
      // Subir los subtítulos para que no tapen la barra de controles
      track.addEventListener('load', () => { for (const cue of track.track.cues) { cue.snapToLines = true; cue.line = -5; } });
    }
    cc.setAttribute('aria-pressed', String(!!item?.subsOn));
    this.emit('text', item);
  }

  toggleSubs() {
    const item = this.current;
    if (!item?.subtitles) return;
    item.subsOn = !item.subsOn;
    const t = this.video.textTracks[0];
    if (t) t.mode = item.subsOn ? 'showing' : 'hidden';
    document.getElementById('c-cc').setAttribute('aria-pressed', String(item.subsOn));
  }

  #setNow(item) {
    document.getElementById('now-title').textContent = item ? this.title(item) : 'Nada en reproducción';
    document.getElementById('now-meta').textContent = item ? this.describe(item) : 'Abre archivos o elige algo de la biblioteca';
    const m = item?.metrics;
    this.badgeEl.hidden = !m || item.media === 'audio';
    if (m && item.media !== 'audio') {
      const c = CODECS[m.codec];
      this.badgeEl.style.setProperty('--c', c?.color ?? 'var(--accent)');
      this.badgeEl.innerHTML = `<b>${m.preset ?? c?.name ?? m.codec}</b>${m.crf != null ? `<span>CRF ${m.crf}</span>` : ''}${Number.isFinite(m.psnr) ? `<span>PSNR ${fmtNum(m.psnr)} dB</span>` : ''}${Number.isFinite(m.ssim) ? `<span>SSIM ${fmtNum(m.ssim, 3)}</span>` : ''}`;
    }
  }

  #visible(item) {
    return this.filter === 'all' || item.media === this.filter;
  }

  render() {
    this.listEl.innerHTML = '';
    const shown = this.items.filter((i) => this.#visible(i));
    const empty = document.getElementById('playlist-empty');
    empty.hidden = shown.length > 0;
    if (this.items.length && !shown.length) empty.textContent = 'No hay nada en esta categoría.';
    // Sin nada en la biblioteca se ve la bienvenida (ver onboarding.js)
    document.getElementById('tab-player').classList.toggle('is-empty', !this.items.length);
    for (const item of shown) {
      const li = document.createElement('li');
      li.tabIndex = 0;
      li.classList.toggle('current', item.id === this.current?.id);
      if (item.metrics?.codec) li.style.setProperty('--c', CODECS[item.metrics.codec]?.color);
      const art = item.cover || item.thumb;
      li.innerHTML = `<span class="art ${item.media}">${art ? `<img alt="" width="44" height="44" loading="lazy" src="${art}">` : icon[item.media] ?? ''}</span>
        <span class="name"></span><span class="item-actions"></span>`;
      const name = li.querySelector('.name');
      name.textContent = this.title(item);
      name.title = item.label;
      const sub = document.createElement('span');
      sub.className = 'sub';
      const extras = [item.subtitles && 'Subtítulos', item.lyrics?.length && 'Letra', item.offline && 'Sin conexión'].filter(Boolean);
      sub.textContent = [this.describe(item), ...extras].filter(Boolean).join(' · ');
      name.append(sub);

      const actions = li.querySelector('.item-actions');
      li.addEventListener('click', () => this.play(item));
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.play(item); });
      this.emit('render-item', { item, li, actions });
      const del = document.createElement('button');
      del.className = 'icon';
      del.innerHTML = icon.remove;
      del.title = del.ariaLabel = 'Quitar de la biblioteca';
      del.addEventListener('click', (e) => { e.stopPropagation(); this.remove(item); });
      actions.append(del);
      this.listEl.append(li);
    }
    this.emit('render');
  }

  // ---------------------------------------------------------------- controles
  #controls() {
    const v = this.video, stage = this.stage;
    const $ = (id) => document.getElementById(id);
    const seek = $('seek-input'), vol = $('c-vol'), mute = $('c-mute');

    const togglePlay = () => (v.paused ? v.play() : v.pause());
    $('c-play').addEventListener('click', togglePlay);
    $('c-next').addEventListener('click', () => this.next(1));
    $('c-prev').addEventListener('click', () => (v.currentTime > 3 ? (v.currentTime = 0) : this.next(-1)));
    v.addEventListener('click', togglePlay);
    $('music-view').addEventListener('click', (e) => { if (!e.target.closest('.lyrics li')) togglePlay(); });
    v.addEventListener('dblclick', () => this.toggleFullscreen());
    v.addEventListener('play', () => stage.classList.add('playing'));
    v.addEventListener('pause', () => stage.classList.remove('playing'));

    $('c-shuffle').addEventListener('click', (e) => {
      this.shuffle = !this.shuffle;
      e.currentTarget.setAttribute('aria-pressed', String(this.shuffle));
    });
    $('c-repeat').addEventListener('click', (e) => {
      this.repeat = { off: 'all', all: 'one', one: 'off' }[this.repeat];
      const b = e.currentTarget;
      b.dataset.mode = this.repeat;
      b.title = { off: 'Repetir: no', all: 'Repetir: toda la lista', one: 'Repetir: esta pista' }[this.repeat];
      b.setAttribute('aria-pressed', String(this.repeat !== 'off'));
    });
    $('c-cc').addEventListener('click', () => this.toggleSubs());

    // Barra de progreso: valor 0..1000 para no depender de la duración
    let seeking = false;
    const updateTime = () => {
      const d = v.duration || 0;
      $('t-cur').textContent = fmtTime(v.currentTime);
      $('t-dur').textContent = Number.isFinite(d) ? fmtTime(d) : 'Directo';
      const p = Number.isFinite(d) && d ? (v.currentTime / d) * 100 : 0;
      $('seek-fill').style.width = `${p}%`;
      if (!seeking) seek.value = p * 10;
      if (d && v.buffered.length) $('seek-buffer').style.width = `${(v.buffered.end(v.buffered.length - 1) / d) * 100}%`;
    };
    v.addEventListener('timeupdate', updateTime);
    v.addEventListener('durationchange', updateTime);
    v.addEventListener('progress', updateTime);
    seek.addEventListener('input', () => {
      seeking = true;
      if (Number.isFinite(v.duration)) v.currentTime = (seek.value / 1000) * v.duration;
    });
    seek.addEventListener('change', () => (seeking = false));
    $('seek').addEventListener('pointermove', (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      const x = Math.min(Math.max(0, e.clientX - r.left), r.width);
      const tip = $('seek-tip');
      tip.style.left = `${x}px`;
      tip.textContent = fmtTime((x / r.width) * (v.duration || 0));
    });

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

    // Ocultar los controles tras 2,5 s sin mover el ratón (solo con vídeo)
    let hideTimer;
    const wake = () => {
      stage.classList.remove('hide-ui');
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => { if (!v.paused && this.current?.media !== 'audio') stage.classList.add('hide-ui'); }, 2500);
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
    for (const t of [stage, document.querySelector('.side')]) {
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
      if (document.querySelector('dialog[open]')) return;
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
        case 'c': case 'C': this.toggleSubs(); break;
        case 'n': case 'N': this.next(1); break;
        case 'p': case 'P': this.next(-1); break;
        default: return;
      }
      this.stage.dispatchEvent(new PointerEvent('pointermove'));
    });
  }
}
