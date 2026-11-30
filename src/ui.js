// Utilidades de interfaz compartidas por todos los módulos.

// Metadatos de cada códec: nombre visible y color (barras SMPTE, ver style.css)
export const CODECS = {
  h264: { name: 'H.264', long: 'H.264 / AVC', color: 'var(--c-h264)', hex: '#e5cf4a' },
  mpeg4: { name: 'MPEG-4', long: 'MPEG-4 Part 2', color: 'var(--c-mpeg4)', hex: '#5a78e0' },
  vp8: { name: 'VP8', long: 'VP8', color: 'var(--c-vp8)', hex: '#5bc06a' },
  mjpeg: { name: 'MJPEG', long: 'Motion JPEG', color: 'var(--c-mjpeg)', hex: '#c65bb6' },
};

export function fmtTime(s) {
  if (!Number.isFinite(s)) return '0:00';
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

export function fmtBytes(b) {
  if (b >= 1e9) return `${(b / 1e9).toFixed(2).replace('.', ',')} GB`;
  if (b >= 1e6) return `${(b / 1e6).toFixed(1).replace('.', ',')} MB`;
  return `${Math.round(b / 1e3)} KB`;
}

export const fmtNum = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d).replace('.', ',') : '∞');

// Pinta la parte "rellena" de un deslizador (ver input[type=range] en style.css)
export function rangeFill(el) {
  const min = Number(el.min || 0), max = Number(el.max || 100);
  el.style.setProperty('--p', `${((Number(el.value) - min) / (max - min)) * 100}%`);
}
export function initRanges(root = document) {
  root.querySelectorAll('input[type=range]').forEach((el) => {
    rangeFill(el);
    el.addEventListener('input', () => rangeFill(el));
  });
}

// Avisos temporales en la esquina inferior derecha
export function toast(message, { type = 'info', action, onAction, timeout = 5000 } = {}) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const text = document.createElement('span');
  text.textContent = message;
  el.append(text);
  if (action) {
    const b = document.createElement('button');
    b.className = 'btn primary small';
    b.textContent = action;
    b.addEventListener('click', () => { onAction?.(); el.remove(); });
    el.append(b);
  }
  document.getElementById('toasts').append(el);
  if (timeout) setTimeout(() => el.remove(), timeout);
  return el;
}

export const icon = {
  save: '<svg viewBox="0 0 24 24"><path d="M7 4h10v16l-5-3.5L7 20z"/></svg>',
  saved: '<svg viewBox="0 0 24 24"><path d="M7 4h10v16l-5-3.5L7 20z" class="fill"/></svg>',
  remove: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" class="fill"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><rect x="7" y="5" width="3.5" height="14" rx="1" class="fill"/><rect x="13.5" y="5" width="3.5" height="14" rx="1" class="fill"/></svg>',
  stepBack: '<svg viewBox="0 0 24 24"><path d="M7 6v12"/><path d="M18 6v12l-8.5-6z" class="fill"/></svg>',
  stepFwd: '<svg viewBox="0 0 24 24"><path d="M17 6v12"/><path d="M6 6v12l8.5-6z" class="fill"/></svg>',
};
