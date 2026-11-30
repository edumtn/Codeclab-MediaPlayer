// Punto de entrada: conecta los módulos entre sí.
// Regla del equipo: cada módulo solo se comunica con los demás a través de `player`
// (ver README, sección "Contrato entre módulos").
import './style.css';
import { Player } from './player/player.js';
import { initOffline } from './player/offline.js';
import { initStream } from './stream/hls.js';
import { initLab } from './lab/lab.js';
import { initAudioViz } from './viz/audio.js';
import { initPWA } from './pwa.js';
import { initRanges } from './ui.js';

const player = new Player(document.getElementById('video'));

function showTab(name) {
  document.querySelectorAll('.rail button').forEach((b) => {
    const on = b.dataset.tab === name;
    b.classList.toggle('active', on);
    on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  });
  document.querySelectorAll('.view').forEach((s) => s.classList.toggle('active', s.id === `tab-${name}`));
  history.replaceState(null, '', `#${name}`);
}
document.querySelectorAll('.rail button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
if (['player', 'lab', 'stream'].includes(location.hash.slice(1))) showTab(location.hash.slice(1));

initRanges();
initOffline(player);
initStream(player, { onPlay: () => showTab('player') });
initLab(player, { onPlay: () => showTab('player') });
initAudioViz(player, document.getElementById('viz-canvas'));
initPWA();
