// ============================================================================
//  PERFILES DE ENTREGA — responsable: Eduardo
// ----------------------------------------------------------------------------
//  Cada perfil compara lo medido con lo que pide el destino. Las cifras salen
//  de documentos oficiales (ver README, bibliografía):
//   · Televisión europea: EBU R128 (−23 LUFS ±0,5 LU, pico real ≤ −1 dBTP) y
//     EBU R103 (niveles de vídeo; en 8 bits, Y entre 5 y 246).
//   · YouTube: «Recommended upload encoding settings» (H.264 High, progresivo,
//     2 B consecutivos, GOP cerrado de la mitad de la frecuencia de imagen,
//     4:2:0, AAC-LC u Opus a 48 kHz, bitrates de referencia).
//   · Spotify: «Loudness normalization» (−14 LUFS; pico real < −1 dBTP, o
//     < −2 dBTP si el máster es más fuerte que −14 LUFS).
// ============================================================================
import { fmtNum } from '../ui.js';

export const PROFILES = {
  tv: { name: 'Televisión (EBU R128)', short: 'televisión', loud: -23, tp: -1 },
  youtube: { name: 'YouTube', short: 'YouTube', loud: null, tp: null },
  music: { name: 'Música en streaming (Spotify)', short: 'Spotify', loud: -14, tp: -1 },
};

// Bitrates SDR recomendados por YouTube (Mbps): [24–30 fps, 48–60 fps]
const YT_BITRATE = [[1080, 8, 12], [720, 5, 7.5], [360, 1, 1.5]];

const ok = (name, value, expected, why) => ({ status: 'ok', name, value, expected, why });
const warn = (name, value, expected, why, fix) => ({ status: 'warn', name, value, expected, why, fix });
const fail = (name, value, expected, why, fix) => ({ status: 'fail', name, value, expected, why, fix });
const info = (name, value, why) => ({ status: 'info', name, value, expected: '—', why });

export function evaluate(profileId, f) {
  const p = PROFILES[profileId];
  const rows = [];
  const L = f.loudness;
  const fps = f.xray?.fps;
  const isVideo = !!f.video;

  // ------------------------------------------------------------ sonoridad
  if (!f.audio) rows.push(info('Audio', 'Sin pista de audio', 'No hay nada que medir en sonoridad.'));
  else if (L && Number.isFinite(L.I)) {
    const I = L.I, TP = L.TP;
    const iTxt = `${fmtNum(I)} LUFS`, tpTxt = `${fmtNum(TP)} dBTP`;
    if (profileId === 'tv') {
      const d = Math.abs(I - p.loud);
      const fix = `ffmpeg -i entrada -af loudnorm=I=-23:TP=-1 salida (o el botón «Corregir sonoridad»)`;
      rows.push(d <= 0.5 ? ok('Sonoridad integrada', iTxt, '−23 ±0,5 LUFS', 'Cumple EBU R128: todos los programas suenan igual de fuertes al cambiar de canal.')
        : d <= 1 ? warn('Sonoridad integrada', iTxt, '−23 ±0,5 LUFS', `Está ${fmtNum(d)} LU fuera del objetivo; solo se tolera ±1 LU en directo.`, fix)
          : fail('Sonoridad integrada', iTxt, '−23 ±0,5 LUFS', `Está ${fmtNum(d)} LU ${I > p.loud ? 'por encima' : 'por debajo'} del objetivo de EBU R128.`, fix));
      rows.push(TP <= -1 ? ok('Pico real', tpTxt, '≤ −1 dBTP', 'Deja margen para que la conversión a digital no recorte entre muestras.')
        : fail('Pico real', tpTxt, '≤ −1 dBTP', 'Supera el pico real máximo de EBU R128: puede distorsionar al codificar o reproducir.', 'Aplica un limitador de pico real a −1 dBTP (loudnorm lo hace).'));
      rows.push(info('Rango de sonoridad (LRA)', `${fmtNum(L.LRA)} LU`, 'EBU R128 no fija un máximo; da una idea de la dinámica del programa.'));
    } else if (profileId === 'music') {
      const d = I - p.loud;
      if (Math.abs(d) <= 1) rows.push(ok('Sonoridad integrada', iTxt, '−14 LUFS', 'Spotify la reproducirá prácticamente sin cambios.'));
      else if (d > 1) rows.push(warn('Sonoridad integrada', iTxt, '−14 LUFS', `Es ${fmtNum(d)} LU más fuerte: Spotify bajará el volumen y el exceso de compresión no aporta nada.`, 'Masteriza a −14 LUFS integrados (botón «Corregir sonoridad»).'));
      else rows.push(warn('Sonoridad integrada', iTxt, '−14 LUFS', `Es ${fmtNum(-d)} LU más suave: Spotify la subirá, pero solo hasta dejar 1 dB de margen sobre el pico real.`, 'Sube el nivel hasta −14 LUFS cuidando el pico real (botón «Corregir sonoridad»).'));
      const limit = I > -14 ? -2 : -1;
      rows.push(TP <= limit ? ok('Pico real', tpTxt, `≤ ${limit} dBTP`, 'Margen suficiente para que la codificación con pérdida (Ogg/AAC) no añada distorsión.')
        : fail('Pico real', tpTxt, `≤ ${limit} dBTP`, I > -14 ? 'Si el máster es más fuerte que −14 LUFS, Spotify pide el pico real por debajo de −2 dBTP.' : 'Spotify pide el pico real por debajo de −1 dBTP para formatos con pérdida.', 'Limitador de pico real (loudnorm con TP=-1 o −2).'));
      if (f.audioXray?.clipped) rows.push(warn('Saturación', `${f.audioXray.clipped.toLocaleString('es-ES')} muestras`, 'Ninguna', 'Hay recorte digital en el archivo: suena áspero y ninguna normalización lo arregla.', 'Vuelve a exportar desde el proyecto con menos ganancia.'));
    } else {
      rows.push(info('Sonoridad integrada', iTxt, 'YouTube ajusta el volumen al reproducir; como referencia, la música en streaming se normaliza a −14 LUFS.'));
      rows.push(TP <= -1 ? ok('Pico real', tpTxt, '≤ −1 dBTP', 'Margen para la recompresión de YouTube.')
        : warn('Pico real', tpTxt, '≤ −1 dBTP', 'Con picos tan altos la recompresión a AAC/Opus puede distorsionar.', 'Limitador de pico real a −1 dBTP.'));
    }
  } else rows.push(info('Sonoridad', 'Sin medida', 'La pista de audio es demasiado corta o está en silencio.'));

  // Audio: formato
  if (f.audio && profileId === 'youtube') {
    const c = f.audio.codec_name, sr = Number(f.audio.sample_rate), ch = f.audio.channels;
    rows.push(/^(aac|opus)$/.test(c) ? ok('Códec de audio', c.toUpperCase(), 'AAC-LC u Opus', 'Lo que recomienda YouTube.')
      : warn('Códec de audio', (c || '?').toUpperCase(), 'AAC-LC u Opus', 'YouTube recomienda AAC-LC u Opus.', 'ffmpeg -i entrada -c:v copy -c:a aac -b:a 192k salida.mp4'));
    rows.push(sr === 48000 ? ok('Frecuencia de muestreo', '48 kHz', '48 kHz', 'La de referencia en vídeo.')
      : warn('Frecuencia de muestreo', `${fmtNum(sr / 1000)} kHz`, '48 kHz', 'YouTube recomienda 48 kHz.', 'ffmpeg -i entrada -c:v copy -ar 48000 -c:a aac salida.mp4'));
    rows.push(ch >= 2 ? ok('Canales', ch === 2 ? 'Estéreo' : `${ch} canales`, 'Estéreo (o estéreo + 5.1)', 'Correcto.')
      : warn('Canales', 'Mono', 'Estéreo', 'YouTube recomienda estéreo.', 'ffmpeg -i entrada -c:v copy -ac 2 -c:a aac salida.mp4'));
  }

  // ------------------------------------------------------------ vídeo
  if (!isVideo) {
    if (profileId !== 'music') rows.push(info('Vídeo', 'Sin pista de vídeo', 'Solo se ha comprobado el audio.'));
    return summarize(rows, p);
  }
  const v = f.video, x = f.xray;
  const field = v.field_order;
  const interlaced = field && !/progressive|unknown/.test(field);
  if (profileId !== 'music') {
    rows.push(!interlaced ? ok('Barrido', field === 'progressive' ? 'Progresivo' : 'Progresivo (no indica lo contrario)', 'Progresivo', 'Los televisores y pantallas actuales son progresivos (Tema 1).')
      : (profileId === 'youtube' ? fail : warn)('Barrido', `Entrelazado (${field})`, 'Progresivo', 'El entrelazado produce dientes de sierra en movimiento en pantallas progresivas.', 'ffmpeg -i entrada -vf yadif -c:a copy salida.mp4'));
  }

  // Niveles de vídeo (EBU R103) a partir de signalstats
  if (f.levels?.length) {
    const deep = f.levels.some((l) => l.ymax > 255);
    const k = deep ? 4 : 1;
    const ymin = Math.min(...f.levels.map((l) => l.ymin)), ymax = Math.max(...f.levels.map((l) => l.ymax));
    const brng = f.levels.reduce((a, l) => a + (l.brng || 0), 0) / f.levels.length;
    const lo = 5 * k, hi = 246 * k;
    const val = `Y de ${fmtNum(ymin, 0)} a ${fmtNum(ymax, 0)}${deep ? ' (10 bits)' : ''}; ${fmtNum(brng, 2)} % de píxeles fuera de 16–235`; // BRNG ya es un porcentaje
    if (profileId === 'tv') {
      rows.push(ymin >= lo && ymax <= hi ? ok('Niveles de vídeo', val, `Y entre ${lo} y ${hi} (EBU R103)`, 'Ni negros ni blancos fuera del margen que tolera la emisión.')
        : fail('Niveles de vídeo', val, `Y entre ${lo} y ${hi} (EBU R103)`, ymax > hi ? 'Hay blancos por encima de lo permitido: la emisora los recortará.' : 'Hay negros por debajo de lo permitido.', 'ffmpeg -i entrada -vf "lutyuv=y=clip(val\\,16\\,235)" -c:a copy salida.mp4'));
    } else {
      rows.push(info('Niveles de vídeo', val, 'Medido en el YUV original de los fotogramas clave. En internet no se exige el rango de televisión.'));
    }
    const blacks = f.levels.filter((l) => l.ymax <= 40 * k && l.yavg <= 25 * k);
    if (blacks.length) rows.push(warn('Fotogramas negros', `${blacks.length} de ${f.levels.length} fotogramas clave`, 'Ninguno fuera de los cortes previstos', `Primero en ${fmtTime(blacks[0].t)}: comprueba que no sea un hueco de montaje.`, 'Revisa el montaje en esos instantes.'));
  }

  if (profileId === 'youtube' && x) {
    const fmt = f.format.format_name || '';
    rows.push(/mp4|mov/.test(fmt) ? ok('Contenedor', 'MP4', 'MP4 (inicio rápido)', 'El que recomienda YouTube.')
      : warn('Contenedor', fmt.split(',')[0].toUpperCase(), 'MP4', 'YouTube recomienda MP4.', 'ffmpeg -i entrada -c copy -movflags +faststart salida.mp4'));
    const isH264 = x.codec === 'h264';
    rows.push(isH264 ? ok('Códec de vídeo', 'H.264', 'H.264', 'El que recomienda YouTube.')
      : warn('Códec de vídeo', (x.codec || '?').toUpperCase(), 'H.264', 'YouTube recomienda subir en H.264.', 'ffmpeg -i entrada -c:v libx264 -profile:v high -crf 18 -c:a copy salida.mp4'));
    if (isH264) rows.push(/high/i.test(x.profile || '') ? ok('Perfil H.264', x.profile, 'High', 'Permite fotogramas B y CABAC.')
      : warn('Perfil H.264', x.profile || '?', 'High', `El perfil ${x.profile} no admite todas las herramientas: el archivo ocupa más a igual calidad.`, 'ffmpeg -i entrada -c:v libx264 -profile:v high -bf 2 -c:a copy salida.mp4'));
    const gopMax = fps ? Math.round(fps / 2) : null;
    if (gopMax) rows.push(x.gop.max <= gopMax + 1 ? ok('GOP', `${fmtNum(x.gop.avg, 0)} fotogramas`, `≤ ${gopMax} (mitad de ${fmtNum(fps, 0)} fps)`, 'Fotogramas clave frecuentes: YouTube corta y recomprime mejor.')
      : warn('GOP', `${fmtNum(x.gop.avg, 0)} fotogramas (${fmtNum(x.gop.avg / fps)} s)`, `≤ ${gopMax} (mitad de ${fmtNum(fps, 0)} fps)`, 'YouTube recomienda un GOP cerrado de la mitad de la frecuencia de imagen.', `ffmpeg -i entrada -c:v libx264 -profile:v high -g ${gopMax} -bf 2 -c:a copy salida.mp4`));
    rows.push(x.maxConsecutiveB === 2 ? ok('Fotogramas B', '2 seguidos', '2 seguidos', 'Lo recomendado.')
      : warn('Fotogramas B', x.maxConsecutiveB ? `${x.maxConsecutiveB} seguidos` : 'Ninguno', '2 seguidos', x.maxConsecutiveB ? 'YouTube recomienda 2 fotogramas B consecutivos.' : 'Sin fotogramas B el archivo ocupa más a igual calidad (perfil Baseline o preset ultrafast).', 'Añade -bf 2 al codificar con libx264.'));
    rows.push(/420/.test(x.pixFmt || '') ? ok('Submuestreo de croma', '4:2:0', '4:2:0', 'El que espera YouTube (Tema 1).')
      : warn('Submuestreo de croma', x.pixFmt, '4:2:0', 'YouTube recomienda 4:2:0.', 'Añade -pix_fmt yuv420p.'));
    const ref = YT_BITRATE.find(([h]) => x.height >= h * 0.95 && x.height <= h * 1.05);
    if (ref && fps) {
      const target = fps > 31 ? ref[2] : ref[1];
      const mbps = x.avgKbps / 1000;
      rows.push(mbps >= target * 0.75 ? ok('Bitrate de vídeo', `${fmtNum(mbps)} Mbps`, `≈ ${fmtNum(target)} Mbps (${ref[0]}p)`, 'Suficiente: YouTube recomprimirá a partir de un original con calidad.')
        : warn('Bitrate de vídeo', `${fmtNum(mbps)} Mbps`, `≈ ${fmtNum(target)} Mbps (${ref[0]}p)`, 'Por debajo de lo recomendado: la recompresión de YouTube partirá de una imagen ya degradada.', `Exporta con -b:v ${target}M o con -crf 18.`));
    } else rows.push(info('Bitrate de vídeo', `${fmtNum(x.avgKbps / 1000)} Mbps`, 'Para esta resolución no se compara con la tabla de YouTube.'));
  } else if (x) {
    rows.push(info('Vídeo', `${(x.codec || '?').toUpperCase()} ${x.width}×${x.height}, ${fmtNum(x.fps, 0)} fps`, 'Datos del flujo (ver Radiografía).'));
  }
  return summarize(rows, p);
}

function summarize(rows, p) {
  const fails = rows.filter((r) => r.status === 'fail').length, warns = rows.filter((r) => r.status === 'warn').length;
  const status = fails ? 'fail' : warns ? 'warn' : 'ok';
  const title = fails ? `No apto para ${p.short}: ${fails} ${fails === 1 ? 'problema' : 'problemas'}`
    : warns ? `Apto para ${p.short} con ${warns} ${warns === 1 ? 'aviso' : 'avisos'}` : `Apto para ${p.short}`;
  return { status, title, rows };
}

function fmtTime(s) { const m = Math.floor(s / 60); return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`; }
