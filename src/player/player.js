// ============================================================================
//  REPRODUCTOR — responsable: Eduardo
// ----------------------------------------------------------------------------
//  Contrato público (lo usan lab.js, hls.js y offline.js; NO cambiar sin avisar):
//    player.add(item)              -> añade a la lista. item = { id, label, src, kind, metrics?, blob? }
//                                      kind: 'file' | 'hls' | 'lab'
//    player.play(item)             -> añade (si no está) y reproduce
//    player.video                  -> el <video> (para visualizadores)
//    player.on('change', fn)       -> fn(item) cada vez que cambia lo que suena
//    player.setSourceHandler(kind, fn) -> fn(video, item) para fuentes especiales (HLS)
//
//  TODO Eduardo:
//    [ ] Subtítulos WebVTT: botón para cargar un .vtt y añadir <track> al vídeo
//    [ ] Media Session API (controles del sistema / teclas multimedia / móvil)
//    [ ] Recordar posición de reproducción por archivo (localStorage)
//    [ ] Velocidad de reproducción (0.5x – 2x) y modo repetir/aleatorio
//    [ ] Arrastrar archivos sobre la ventana para añadirlos (drag & drop)
// ============================================================================

export class Player {
  constructor(video) {
    this.video = video;
    this.items = [];
    this.current = null;
    this.listeners = {};
    this.sourceHandlers = {};
    this.cleanup = null;

    this.listEl = document.getElementById('playlist');
    this.nowEl = document.getElementById('now-playing');
    this.badgeEl = document.getElementById('metrics-badge');

    document.getElementById('file-input').addEventListener('change', (e) => {
      const files = [...e.target.files];
      files.forEach((f, i) => {
        const item = { id: crypto.randomUUID(), label: f.name, src: URL.createObjectURL(f), kind: 'file', blob: f };
        i === 0 ? this.play(item) : this.add(item);
      });
      e.target.value = '';
    });

    video.addEventListener('ended', () => this.next());
    this.#shortcuts();
  }

  on(event, fn) { (this.listeners[event] ||= []).push(fn); }
  emit(event, data) { (this.listeners[event] || []).forEach((fn) => fn(data)); }
  setSourceHandler(kind, fn) { this.sourceHandlers[kind] = fn; }

  add(item) {
    if (!this.items.find((i) => i.id === item.id)) this.items.push(item);
    this.render();
    return item;
  }

  remove(item) {
    this.items = this.items.filter((i) => i.id !== item.id);
    this.render();
    this.emit('remove', item);
  }

  async play(item) {
    this.add(item);
    if (this.cleanup) { this.cleanup(); this.cleanup = null; }
    this.current = item;

    const handler = this.sourceHandlers[item.kind];
    if (handler) {
      this.cleanup = await handler(this.video, item);
    } else {
      this.video.src = item.src;
    }
    this.video.play().catch(() => {}); // el navegador puede bloquear autoplay: no es un error

    this.nowEl.textContent = `▶ ${item.label}`;
    if (item.metrics) {
      const m = item.metrics;
      this.badgeEl.textContent = `${m.codec.toUpperCase()} · CRF ${m.crf} · PSNR ${m.psnr?.toFixed(1) ?? '–'} dB · SSIM ${m.ssim?.toFixed(3) ?? '–'}`;
      this.badgeEl.hidden = false;
    } else {
      this.badgeEl.hidden = true;
    }
    this.render();
    this.emit('change', item);
  }

  next(step = 1) {
    if (!this.items.length) return;
    const idx = this.items.findIndex((i) => i.id === this.current?.id);
    const nextItem = this.items[(idx + step + this.items.length) % this.items.length];
    if (nextItem) this.play(nextItem);
  }

  render() {
    this.listEl.innerHTML = '';
    for (const item of this.items) {
      const li = document.createElement('li');
      li.classList.toggle('current', item.id === this.current?.id);
      const icon = { file: '🎞', hls: '📡', lab: '🧪', offline: '💾' }[item.kind] || '🎞';
      li.innerHTML = `<span>${icon}</span><span class="name" title="${item.label}"></span>`;
      li.querySelector('.name').textContent = item.label;
      li.addEventListener('click', () => this.play(item));
      // Otros módulos (p. ej. offline.js) pueden añadir botones por elemento:
      this.emit('render-item', { item, li });
      const del = document.createElement('button');
      del.textContent = '✕';
      del.title = 'Quitar de la lista';
      del.addEventListener('click', (e) => { e.stopPropagation(); this.remove(item); });
      li.append(del);
      this.listEl.append(li);
    }
  }

  #shortcuts() {
    document.addEventListener('keydown', (e) => {
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
      const v = this.video;
      switch (e.key) {
        case ' ': e.preventDefault(); v.paused ? v.play() : v.pause(); break;
        case 'ArrowRight': v.currentTime += 5; break;
        case 'ArrowLeft': v.currentTime -= 5; break;
        case 'ArrowUp': e.preventDefault(); v.volume = Math.min(1, v.volume + 0.1); break;
        case 'ArrowDown': e.preventDefault(); v.volume = Math.max(0, v.volume - 0.1); break;
        case 'f': case 'F': document.fullscreenElement ? document.exitFullscreen() : v.requestFullscreen(); break;
        case 'm': case 'M': v.muted = !v.muted; break;
        case 'n': case 'N': this.next(1); break;
        case 'p': case 'P': this.next(-1); break;
      }
    });
  }
}
