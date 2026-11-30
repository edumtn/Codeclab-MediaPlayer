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

const player = new Player(document.getElementById('video'));

function showTab(name) {
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('active', s.id === `tab-${name}`));
}
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

initOffline(player);
initStream(player, { onPlay: () => showTab('player') });
initLab(player, { onPlay: () => showTab('player') });
initAudioViz(player, document.getElementById('viz-canvas'));
initPWA();
