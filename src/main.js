// Punto de entrada: conecta los módulos entre sí.
// Regla del equipo: cada módulo solo se comunica con los demás a través de `player`
// (ver README, sección "Contrato entre módulos").
import './style.css';
import { Player } from './player/player.js';
import { initOffline } from './player/offline.js';
import { initMusicView } from './player/music.js';
import { initInfo } from './player/info.js';
import { initSave } from './player/save.js';
import { initXray } from './player/xray.js';
import { initSession } from './player/session.js';
import { initQC } from './player/qc.js';
import { initMeters } from './viz/meters.js';
import { initScopes } from './viz/scopes.js';
import { AudioEngine } from './audio/engine.js';
import { initAudioViz } from './viz/audio.js';
import { initStream } from './stream/hls.js';
import { initLab } from './lab/lab.js';
import { initPWA } from './pwa.js';
import { initOnboarding } from './onboarding.js';
import { initRanges } from './ui.js';

const video = document.getElementById('video');
const engine = new AudioEngine(video);
const player = new Player(video);

// --- Navegación entre secciones
function showTab(name) {
  document.querySelectorAll('.nav button').forEach((b) => {
    const on = b.dataset.tab === name;
    b.classList.toggle('active', on);
    on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  });
  document.querySelectorAll('.view').forEach((s) => s.classList.toggle('active', s.id === `tab-${name}`));
  history.replaceState(null, '', `#${name}`);
  window.scrollTo({ top: 0 });
}
document.querySelectorAll('.nav button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
document.querySelector('.brand').addEventListener('click', (e) => { e.preventDefault(); showTab('player'); });
if (['player', 'lab', 'stream'].includes(location.hash.slice(1))) showTab(location.hash.slice(1));

// --- Pestañas del panel de herramientas (radiografía / ecualizador / información técnica)
const info = initInfo(player, engine);
const xray = initXray(player);
const qc = initQC(player);
document.getElementById('tools-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  b.parentElement.querySelectorAll('button').forEach((x) => {
    x.classList.toggle('on', x === b);
    x.setAttribute('aria-selected', String(x === b));
  });
  document.querySelectorAll('.tool').forEach((t) => (t.hidden = t.dataset.tool !== b.dataset.t));
  document.getElementById('eq-preset-wrap').hidden = b.dataset.t !== 'eq';
  info.render();
  xray.redraw();
  qc.show();
});

initRanges();
initOffline(player);
initMusicView(player, engine);
initAudioViz(engine, document.getElementById('viz-canvas'));
initSave(player);
initSession(player);
initMeters(engine, player);
initScopes(player);
initStream(player, { onPlay: () => showTab('player') });
initLab(player, { onPlay: () => showTab('player') });
initPWA();
initOnboarding(player);
