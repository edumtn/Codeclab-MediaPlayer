// ============================================================================
//  PRIMERA EXPERIENCIA: bienvenida, ejemplos, primeros pasos y ayuda
// ----------------------------------------------------------------------------
//  - Mientras la biblioteca está vacía se ve la bienvenida en lugar de un
//    reproductor negro con paneles vacíos.
//  - «Probar con una canción y un vídeo» carga dos ejemplos que van dentro de
//    la app (public/ejemplos): funciona sin conexión y en la demo de clase.
//  - Primeros pasos: lista corta que se marca sola al usar cada función.
//    Empieza con un paso hecho (abrir la app) para que no arranque en cero.
// ============================================================================
import { toast } from './ui.js';

const KEY = 'codeclab.onboarding';
const EXAMPLES = ['amanecer.mp3', 'amanecer.lrc', 'zoom-fractal.mp4', 'zoom-fractal.srt'];

const STEPS = [
  { id: 'open', text: 'Abrir CodecLab' },
  { id: 'play', text: 'Reproducir una canción o un vídeo' },
  { id: 'text', text: 'Añadir subtítulos o una letra' },
  { id: 'xray', text: 'Pulsar en la radiografía para saltar a un momento' },
  { id: 'qc', text: 'Comprobar si el archivo está listo para publicar' },
  { id: 'save', text: 'Guardar una copia sin conexión' },
];

function load() {
  try { return { done: ['open'], hidden: false, ...JSON.parse(localStorage.getItem(KEY)) }; }
  catch { return { done: ['open'], hidden: false }; }
}
function store(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* sin almacenamiento: no pasa nada */ }
}

export function initOnboarding(player) {
  const state = load();
  const box = document.getElementById('checklist');
  const list = document.getElementById('checklist-list');
  const bar = document.getElementById('checklist-bar');

  function render() {
    list.innerHTML = '';
    for (const s of STEPS) {
      const li = document.createElement('li');
      const done = state.done.includes(s.id);
      li.className = done ? 'done' : '';
      li.innerHTML = `<span class="tick" aria-hidden="true"></span><span></span>`;
      li.lastChild.textContent = s.text;
      if (done) li.setAttribute('aria-label', `${s.text}: hecho`);
      list.append(li);
    }
    const n = state.done.length;
    bar.style.width = `${(n / STEPS.length) * 100}%`;
    document.getElementById('checklist-title').textContent = `Primeros pasos · ${n} de ${STEPS.length}`;
    box.hidden = state.hidden || !player.items.length;
  }

  function mark(id) {
    if (state.done.includes(id)) return;
    state.done.push(id);
    store(state);
    render();
    if (state.done.length === STEPS.length) {
      toast('Ya has probado todo lo esencial de CodecLab.');
      setTimeout(() => { state.hidden = true; store(state); render(); }, 2500);
    }
  }

  // Cada paso se marca solo al usar la función correspondiente
  player.on('change', (item) => item && mark('play'));
  player.on('text', () => mark('text'));
  player.on('update', (item) => item?.offline && mark('save'));
  player.on('render', render);
  document.getElementById('xray').addEventListener('click', (e) => e.target.closest('canvas, .moments button') && mark('xray'));
  document.getElementById('tools-tabs').addEventListener('click', (e) => e.target.closest('[data-t=qc]') && player.current && mark('qc'));

  document.getElementById('checklist-close').addEventListener('click', () => {
    state.hidden = true;
    store(state);
    render();
    toast('Puedes volver a verlos desde el botón de ayuda.');
  });

  // --- Ayuda
  const help = document.getElementById('help-dialog');
  document.getElementById('help-btn').addEventListener('click', () => help.showModal());
  document.getElementById('help-checklist').addEventListener('click', () => {
    state.hidden = false;
    store(state);
    help.close();
    render();
    if (!player.items.length) toast('Los primeros pasos aparecen al abrir el primer archivo.');
    else box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  // --- Ejemplos incluidos en la app
  const demo = document.getElementById('demo-btn');
  demo.addEventListener('click', async () => {
    demo.disabled = true;
    demo.textContent = 'Cargando ejemplos…';
    try {
      const files = await Promise.all(EXAMPLES.map(async (name) => {
        const res = await fetch(`${import.meta.env.BASE_URL}ejemplos/${name}`);
        if (!res.ok) throw new Error(name);
        const blob = await res.blob();
        return new File([blob], name, { type: blob.type });
      }));
      await player.addFiles(files);
    } catch (err) {
      toast(`No se ha podido cargar el ejemplo ${err.message}. Abre tus propios archivos.`, { type: 'error' });
    } finally {
      demo.disabled = false;
      demo.textContent = 'Probar con una canción y un vídeo';
    }
  });

  // --- La bienvenida también acepta archivos arrastrados
  const drop = document.getElementById('welcome-drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('dragover');
    player.addFiles(e.dataTransfer.files);
  });

  // Dibujo del GOP de la bienvenida: I grande, P mediano, B pequeño
  const art = document.querySelector('.gop-art');
  const pattern = 'IBBPBBPBBPBBIBBPBBPBBP';
  const h = { I: 100, P: 58, B: 30 };
  art.innerHTML = [...pattern].map((t, i) => `<i class="t-${t}" style="--h:${h[t]}%;--d:${i * 35}ms"></i>`).join('');

  render();
}
