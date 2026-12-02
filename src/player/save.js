// ============================================================================
//  GUARDAR SIN CONEXIÓN — responsable: Eduardo (interfaz) y compañero (ffmpeg)
// ----------------------------------------------------------------------------
//  Como en Spotify o Netflix: se elige una calidad, la app convierte el archivo
//  en el propio navegador (ffmpeg.wasm) y lo guarda en la biblioteca local.
//  Al terminar muestra cuánto ocupa, cuánto se ha ahorrado y —en vídeo— cuánta
//  calidad se ha perdido (PSNR y SSIM medidos en los primeros 10 s), con la
//  opción de comparar el resultado con el original (cortinilla A/B).
//  Aquí es donde el reproductor cubre el requisito de "Compresión".
// ============================================================================
import { convert, measure, cancel, SAVE_PRESETS } from '../lab/ffmpeg.js';
import { createComparator } from '../lab/compare.js';
import { saveItem, downloadItem } from './offline.js';
import { fmtBytes, fmtNum, fmtTime, toast } from '../ui.js';

const LONG = 600; // a partir de 10 min se propone guardar solo el principio

export function initSave(player) {
  const $ = (id) => document.getElementById(id);
  const dialog = $('save-dialog'), btn = $('save-btn');
  const steps = { choose: $('save-step-choose'), work: $('save-step-work'), done: $('save-step-done') };
  let source = null, copy = null, working = false, comparator = null;

  const canSave = (item) => !!item?.blob && item.media !== 'hls';
  player.on('change', (item) => (btn.disabled = !canSave(item)));
  player.on('update', (item) => { if (item === player.current) btn.disabled = !canSave(item); });

  const show = (name) => Object.entries(steps).forEach(([k, el]) => (el.hidden = k !== name));

  btn.addEventListener('click', () => {
    source = player.current;
    if (!canSave(source)) return;
    copy = null;
    $('save-item').textContent = `${player.title(source)} · ${fmtBytes(source.blob.size)}`;
    $('save-compare').innerHTML = '';
    buildOptions();
    show('choose');
    dialog.showModal();
  });

  function buildOptions() {
    const media = source.media;
    const dur = Number.isFinite(player.video.duration) ? player.video.duration : null;
    const list = $('quality-list');
    const orig = `<label class="quality"><input type="radio" name="q" value="original" ${source.offline ? 'disabled' : 'checked'} />
      <span><b>Original</b><small>Tal cual, ${fmtBytes(source.blob.size)}${source.offline ? '. Ya está guardado' : ''}</small></span></label>`;
    const opts = SAVE_PRESETS[media].map((p, i) => {
      const est = media === 'audio' && dur ? `, unos ${fmtBytes((p.kbps * 1000 * dur) / 8)}` : '';
      const checked = source.offline ? i === 1 : false;
      return `<label class="quality"><input type="radio" name="q" value="${p.id}" ${checked ? 'checked' : ''} />
        <span><b>${p.name}</b><small>${p.desc}${est}</small></span></label>`;
    }).join('');
    const limit = media === 'video' && dur > LONG
      ? `<label class="check"><input type="checkbox" id="save-limit" checked /> Guardar solo los primeros 10 minutos (el vídeo dura ${fmtTime(dur)} y convertirlo entero tardaría mucho)</label>`
      : '';
    list.innerHTML = orig + opts + limit;
    if (!list.querySelector('input[name=q]:checked')) list.querySelector('input[name=q]:not(:disabled)').checked = true;
  }

  $('save-go').addEventListener('click', run);

  async function run() {
    const choice = dialog.querySelector('input[name=q]:checked')?.value;
    if (!choice) return;
    if (choice === 'original') {
      await saveItem(source);
      player.update(source);
      dialog.close();
      toast(`«${player.title(source)}» guardado sin conexión.`);
      return;
    }
    const media = source.media;
    const preset = SAVE_PRESETS[media].find((p) => p.id === choice);
    const limit = $('save-limit')?.checked ? LONG : null;
    working = true;
    show('work');
    const bar = $('save-bar'), status = $('save-status');
    bar.style.width = '0%';
    try {
      status.textContent = 'Cargando el motor de conversión (solo la primera vez, unos 30 MB)…';
      const t0 = performance.now();
      const res = await convert(source.blob, media, preset, { limit }, (p) => {
        bar.style.width = `${p * (media === 'video' ? 85 : 100)}%`;
        status.textContent = `Convirtiendo a calidad ${preset.name.toLowerCase()}… ${Math.round(p * 100)} %`;
      });
      let q = {};
      if (media === 'video') {
        status.textContent = 'Midiendo la calidad frente al original…';
        bar.style.width = '92%';
        q = await measure(source.blob, res.blob, 10);
      }
      bar.style.width = '100%';

      copy = {
        id: crypto.randomUUID(),
        label: `${player.title(source)} (${preset.name}).${res.ext}`,
        ext: res.ext,
        src: URL.createObjectURL(res.blob),
        kind: 'copy', media, blob: res.blob, parentId: source.id,
        title: `${player.title(source)} (${preset.name})`,
        artist: source.artist, album: source.album, year: source.year, cover: source.cover, thumb: source.thumb,
        lyrics: source.lyrics, subtitles: source.subtitles,
        metrics: { preset: preset.name, codec: media === 'video' ? 'h264' : preset.codec, size: res.blob.size, psnr: q.psnr, ssim: q.ssim },
      };
      await saveItem(copy);
      player.add(copy);
      showResult(preset, res, q, (performance.now() - t0) / 1000, limit);
    } catch (err) {
      if (!working) return; // cancelado por el usuario
      console.error(err);
      show('choose');
      toast('No se ha podido convertir el archivo. Prueba con otra calidad o guarda el original.', { type: 'error' });
    } finally {
      working = false;
    }
  }

  function showResult(preset, res, q, secs, limit) {
    const before = limit && Number.isFinite(player.video.duration)
      ? source.blob.size * Math.min(1, limit / player.video.duration)
      : source.blob.size;
    const saved = 1 - res.blob.size / before;
    const rows = [
      ['Original', fmtBytes(before) + (limit ? ' (primeros 10 min)' : '')],
      [`Calidad ${preset.name.toLowerCase()}`, fmtBytes(res.blob.size)],
      ['Ahorro de espacio', saved > 0 ? `${Math.round(saved * 100)} %` : 'Ninguno: el original ya estaba muy comprimido'],
      ['Tiempo de conversión', `${fmtNum(secs)} s`],
    ];
    if (Number.isFinite(q.psnr)) rows.push(['PSNR / SSIM (primeros 10 s)', `${fmtNum(q.psnr)} dB / ${fmtNum(q.ssim, 3)}`]);
    $('save-result').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    $('save-verdict').textContent = verdict(source.media, preset, q);
    $('save-compare-btn').hidden = source.media !== 'video';
    show('done');
  }

  function verdict(media, preset, q) {
    if (media === 'audio') {
      return preset.codec === 'opus'
        ? 'Opus está pensado para sonar bien con pocos bits: a 64 kbps la voz y la mayoría de la música siguen sonando limpias, ideal para el móvil.'
        : `A ${preset.kbps} kbps, AAC elimina sobre todo lo que el oído no percibe (enmascaramiento). Es la calidad de las tiendas de música.`;
    }
    const s = q.ssim;
    if (!Number.isFinite(s)) return '';
    if (s >= 0.98) return 'Prácticamente indistinguible del original.';
    if (s >= 0.95) return 'La pérdida apenas se aprecia a tamaño normal; con zoom se ve en los detalles finos.';
    if (s >= 0.9) return 'Se nota en texto pequeño y texturas, pero se ve bien en una pantalla de móvil.';
    return 'Pérdida de calidad visible. Útil solo si el espacio es lo más importante.';
  }

  $('save-cancel').addEventListener('click', () => {
    working = false;
    cancel();
    show('choose');
    toast('Conversión cancelada.');
  });

  $('save-download').addEventListener('click', () => copy && downloadItem(copy));

  $('save-compare-btn').addEventListener('click', () => {
    if (!copy) return;
    const root = $('save-compare');
    root.innerHTML = '<div class="cmp-root"></div>';
    comparator = createComparator(root.firstChild, document.createElement('span'));
    const dur = Math.min(Number.isFinite(player.video.duration) ? player.video.duration : 30, 60);
    comparator.open(source.blob, {
      codec: 'h264', crf: SAVE_PRESETS.video.find((p) => p.name === copy.metrics.preset)?.crf,
      label: copy.metrics.preset, size: copy.blob.size, duration: dur, fps: 25, item: copy,
    });
    $('save-compare-btn').hidden = true;
  });

  dialog.addEventListener('close', () => {
    if (working) { working = false; cancel(); }
    comparator?.reset?.();
    $('save-compare').innerHTML = '';
  });
}
