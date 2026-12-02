// ============================================================================
//  CONTROL DE CALIDAD DE ENTREGA (interfaz) — responsable: Eduardo
// ----------------------------------------------------------------------------
//  La idea de negocio: el control de calidad que hacen las televisiones antes
//  de emitir (con programas profesionales muy caros), gratis y en el navegador
//  para creadores, músicos y estudiantes. Elige un destino (televisión, YouTube,
//  Spotify), mide el archivo y dice si es apto, por qué y cómo arreglarlo.
//  Puede corregir la sonoridad con un clic y descargar el informe.
// ============================================================================
import { qcScan, fixLoudness } from '../lab/ffmpeg.js';
import { analyzeVideo } from '../analysis/video.js';
import { PROFILES, evaluate } from '../qc/profiles.js';
import { saveItem } from './offline.js';
import { fmtNum, toast } from '../ui.js';

const ICON = { ok: '✓', warn: '!', fail: '✕', info: 'i' };
const LABEL = { ok: 'Cumple', warn: 'Aviso', fail: 'No cumple', info: 'Dato' };

export function initQC(player) {
  const root = document.getElementById('qc');
  let profile = null, current = null, running = null;

  const isVisible = () => !root.closest('[hidden]');
  const defaultProfile = (item) => (item?.media === 'audio' ? 'music' : 'youtube');

  player.on('change', (item) => { current = item; profile = defaultProfile(item); show(); });
  root.addEventListener('qc:visible', () => show());

  function header() {
    return `<div class="qc-head">
      <div class="seg" role="radiogroup" aria-label="Destino">
        ${Object.entries(PROFILES).map(([id, p]) => `<button type="button" data-p="${id}" class="${id === profile ? 'on' : ''}" role="radio" aria-checked="${id === profile}">${p.name}</button>`).join('')}
      </div>
      <p class="muted small">Elige dónde vas a publicar: CodecLab mide el archivo y lo compara con lo que pide ese destino.</p>
    </div>`;
  }

  function show() {
    if (!isVisible()) return;
    const item = current;
    if (!item) { root.innerHTML = '<p class="xray-msg">Reproduce algo para comprobar si está listo para publicarse.</p>'; return; }
    if (!item.blob) { root.innerHTML = '<p class="xray-msg">El control de calidad necesita el archivo completo; los streams no se pueden analizar aquí.</p>'; return; }
    if (item.qc) return render(item);
    root.innerHTML = header() + '<p class="xray-msg busy" id="qc-stage">Preparando el análisis…</p>';
    bindHeader(item);
    run(item);
  }

  async function run(item) {
    if (running === item) return;
    running = item;
    try {
      const stage = (t) => { const el = document.getElementById('qc-stage'); if (el && current === item) el.textContent = t; };
      const scan = await qcScan(item.blob, { onStage: stage });
      let xray = item.xray?.kind === 'video' ? item.xray : null;
      if (scan.video && !xray) { stage('Leyendo la estructura del vídeo…'); xray = await analyzeVideo(item.blob); }
      item.qc = { scan, xray, audioXray: item.xray?.kind === 'audio' ? item.xray : null };
      if (current === item) render(item);
    } catch (err) {
      console.error(err);
      if (current === item) root.innerHTML = header() + `<p class="xray-msg">No se ha podido analizar el archivo: ${err.message || err}</p>`;
      bindHeader(item);
    } finally { running = null; }
  }

  function bindHeader(item) {
    root.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => {
      profile = b.dataset.p;
      if (item.qc) render(item); else show();
    }));
  }

  function facts(item) {
    const { scan, xray, audioXray } = item.qc;
    return { ...scan, xray, audioXray };
  }

  function render(item) {
    const res = evaluate(profile, facts(item));
    item.qcResult = { profile, ...res };
    const fixes = res.rows.filter((r) => r.fix);
    const L = item.qc.scan.loudness;
    const target = PROFILES[profile].loud;
    const canFix = L && Number.isFinite(L.I) && target != null && res.rows.some((r) => /Sonoridad|Pico real/.test(r.name) && r.status !== 'ok');
    root.innerHTML = header() + `
      <div class="qc-verdict ${res.status}" role="status"><span class="qc-badge">${ICON[res.status]}</span><div><strong>${res.title}</strong><p>${verdictLine(res, profile)}</p></div></div>
      <div class="table-wrap"><table class="qc-table">
        <thead><tr><th>Comprobación</th><th>Medido</th><th>Objetivo</th><th>Estado</th></tr></thead>
        <tbody>${res.rows.map((r) => `<tr class="${r.status}">
          <td><strong>${r.name}</strong><span>${r.why}</span></td>
          <td class="num">${r.value}</td><td class="num">${r.expected}</td>
          <td><span class="qc-pill ${r.status}"><i aria-hidden="true">${ICON[r.status]}</i>${LABEL[r.status]}</span></td></tr>`).join('')}</tbody>
      </table></div>
      ${fixes.length ? `<details class="qc-fixes"><summary>Cómo corregirlo (${fixes.length})</summary><ul>${fixes.map((r) => `<li><strong>${r.name}:</strong> <code>${escapeHtml(r.fix)}</code></li>`).join('')}</ul></details>` : ''}
      <div class="qc-actions">
        ${canFix ? `<button class="btn primary" id="qc-fix" type="button">Corregir sonoridad a ${fmtNum(target, 0)} LUFS</button>` : ''}
        <button class="btn" id="qc-report" type="button">Descargar informe</button>
      </div>`;
    bindHeader(item);
    root.querySelector('#qc-report').addEventListener('click', () => download(item, res));
    root.querySelector('#qc-fix')?.addEventListener('click', (e) => fix(item, e.currentTarget));
  }

  function verdictLine(res, p) {
    if (res.status === 'ok') return 'Todas las comprobaciones que exige este destino están dentro de los márgenes.';
    if (res.status === 'warn') return 'Se puede publicar, pero hay puntos que mejorar. Abajo tienes por qué y cómo corregirlo.';
    return p === 'tv' ? 'Una emisora lo rechazaría en su control de calidad. Abajo tienes qué falla y cómo corregirlo.' : 'Hay valores fuera de lo que pide el destino. Abajo tienes qué falla y cómo corregirlo.';
  }

  async function fix(item, btn) {
    const p = PROFILES[profile];
    const L = item.qc.scan.loudness;
    btn.disabled = true;
    const orig = btn.textContent;
    try {
      btn.textContent = 'Corrigiendo… 0 %';
      const isVideo = !!item.qc.scan.video;
      const { blob, ext } = await fixLoudness(item.blob, {
        target: p.loud, tp: L.I > -14 && profile === 'music' ? -2 : p.tp, measured: L, isVideo,
        sampleRate: Number(item.qc.scan.audio?.sample_rate) || 48000,
      }, (x) => (btn.textContent = `Corrigiendo… ${Math.round(x * 100)} %`));
      const title = `${player.title(item)} (${fmtNum(p.loud, 0)} LUFS)`;
      const copy = {
        id: crypto.randomUUID(), label: `${title}.${ext}`, ext, title, src: URL.createObjectURL(blob), blob,
        kind: 'copy', media: item.media, artist: item.artist, album: item.album, cover: item.cover, thumb: item.thumb,
        lyrics: item.lyrics, subtitles: item.subtitles, parentId: item.id,
      };
      await saveItem(copy);
      player.add(copy);
      toast(`Copia corregida a ${fmtNum(p.loud, 0)} LUFS añadida a la biblioteca. Reproduciéndola para comprobarla…`);
      player.play(copy);
    } catch (err) {
      console.error(err);
      toast('No se ha podido corregir la sonoridad. Prueba con otro destino o exporta de nuevo desde tu editor.', { type: 'error' });
      btn.disabled = false; btn.textContent = orig;
    }
  }

  function download(item, res) {
    const p = PROFILES[profile];
    const date = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeStyle: 'short' }).format(new Date());
    const html = `<!doctype html><html lang="es"><meta charset="utf-8"><title>Informe de control de calidad: ${escapeHtml(player.title(item))}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:900px;margin:2rem auto;padding:0 1rem;color:#15171c}h1{font-size:1.4rem;margin:0}p.meta{color:#555;margin:.2rem 0 1.2rem}
.v{padding:.8rem 1rem;border-radius:8px;margin-bottom:1rem;font-weight:600}.ok{background:#e6f6ee}.warn{background:#fdf1dc}.fail{background:#fbe4e1}.info{background:#eef1f6}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:.5rem;border-bottom:1px solid #ddd;vertical-align:top}td small{display:block;color:#555}code{font-size:.85em;background:#f3f3f3;padding:.1rem .3rem;border-radius:4px}</style>
<h1>Informe de control de calidad</h1>
<p class="meta">${escapeHtml(item.label)} · Destino: ${p.name} · ${date} · Generado con CodecLab</p>
<div class="v ${res.status}">${res.title}</div>
<table><tr><th>Comprobación</th><th>Medido</th><th>Objetivo</th><th>Estado</th></tr>
${res.rows.map((r) => `<tr class="${r.status}"><td>${r.name}<small>${r.why}</small>${r.fix ? `<small>Cómo corregirlo: <code>${escapeHtml(r.fix)}</code></small>` : ''}</td><td>${r.value}</td><td>${r.expected}</td><td>${LABEL[r.status]}</td></tr>`).join('')}
</table>
<p class="meta">Normas: EBU R128 (sonoridad), ITU-R BS.1770 (medida), EBU R103 (niveles de vídeo), recomendaciones de subida de YouTube y de normalización de Spotify.</p></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    Object.assign(document.createElement('a'), { href: url, download: `informe-qc-${slug(player.title(item))}.html` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  return { show };
}

const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
function escapeHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
