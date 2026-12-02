// ============================================================================
//  MOTOR DE COMPRESIÓN (ffmpeg.wasm) — responsable: compañero
// ----------------------------------------------------------------------------
//  ffmpeg compilado a WebAssembly: comprime en el propio navegador, sin servidor.
//  Usamos el núcleo "single-thread" para no necesitar cabeceras COOP/COEP
//  (así funciona en cualquier hosting, incluido GitHub Pages).
//
//  API:
//    await loadFFmpeg(onLog)
//    await compress(file, { codec, crf, height, duration }, onProgress) -> { blob, preview, ext, ms, fps }
//    await measure(file, blob, duration)                                -> { psnr, ssim }
//    await convert(file, media, preset, { limit }, onProgress)          -> { blob, ext, mime, ms }
//    cancel()  -> detiene lo que esté haciendo ffmpeg (se recarga en la siguiente llamada)
// ============================================================================
import { FFmpeg, FFFSType } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
import coreURL from '@ffmpeg/core?url';
import wasmURL from '@ffmpeg/core/wasm?url';

let ffmpeg = null;
let logLines = [];
let queue = Promise.resolve();
// ffmpeg.wasm no admite dos operaciones a la vez: todas pasan por esta cola
function serial(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

// El vídeo de entrada NO se copia a la memoria de WebAssembly (límite ~2 GB):
// se monta con WORKERFS y ffmpeg lo lee del disco por trozos, según lo necesita.
// Así funcionan vídeos de varios GB.
const asFile = new WeakMap(); // WORKERFS necesita objetos File (con nombre), no Blob
const mounted = new WeakMap(); // instancia -> archivo montado
async function mountInput(blob, ff) {
  ff ||= await loadFFmpeg();
  let file = blob;
  if (!(blob instanceof File)) {
    if (!asFile.has(blob)) asFile.set(blob, new File([blob], `entrada.${(blob.type.split('/')[1] || 'bin').replace(/^x-/, '')}`, { type: blob.type }));
    file = asFile.get(blob);
  }
  const prev = mounted.get(ff);
  if (prev !== file) {
    if (prev) await ff.unmount('/input');
    else await ff.createDir('/input');
    await ff.mount(FFFSType.WORKERFS, { files: [file] }, '/input');
    mounted.set(ff, file);
  }
  return `/input/${file.name}`;
}

// ffprobe va en su PROPIA instancia: en ffmpeg.wasm 0.12, tras un ffprobe la
// siguiente ejecución de ffmpeg en la misma instancia aborta (comprobado).
let prober = null;
async function loadProber() {
  if (prober) return prober;
  prober = new FFmpeg();
  await prober.load({ coreURL, wasmURL });
  return prober;
}

export async function loadFFmpeg() {
  if (ffmpeg) return ffmpeg;
  ffmpeg = new FFmpeg();
  ffmpeg.on('log', ({ message }) => logLines.push(message));
  await ffmpeg.load({ coreURL, wasmURL });
  return ffmpeg;
}

// Parámetros por códec. CRF = Constant Rate Factor: menor => más calidad y más tamaño.
// Para MJPEG y MPEG-4 la calidad va con -q:v (2 = mejor, 31 = peor): convertimos el CRF a esa escala.
const qv = (crf) => String(Math.round(2 + ((crf - 10) / 41) * 29));
const CODECS = {
  // Inter-cuadro (predicción con vectores de movimiento, fotogramas I/P/B) — Tema 4
  h264:  { ext: 'mp4', args: (crf) => ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', crf, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k'] },
  mpeg4: { ext: 'mp4', args: (crf) => ['-c:v', 'mpeg4', '-q:v', qv(crf), '-c:a', 'aac', '-b:a', '96k'] },
  vp8:   { ext: 'webm', args: (crf) => ['-c:v', 'libvpx', '-crf', String(Math.min(63, Math.max(4, crf))), '-b:v', '4M', '-deadline', 'realtime', '-cpu-used', '8', '-c:a', 'libvorbis'] },
  // Solo intra-cuadro: cada fotograma es un JPEG independiente (DCT 8x8) — Temas 3 y 4
  mjpeg: { ext: 'avi', args: (crf) => ['-c:v', 'mjpeg', '-q:v', qv(crf), '-pix_fmt', 'yuvj420p', '-c:a', 'pcm_s16le'] },
  // H.265 y VP9 se cuelgan / fallan en el núcleo single-thread de ffmpeg.wasm (probado). No usar.
};

export function compress(...args) { return serial(() => _compress(...args)); }
async function _compress(file, { codec, crf, height, duration }, onProgress) {
  const ff = await loadFFmpeg();
  const inName = await mountInput(file);

  const { ext, args } = CODECS[codec];
  const outName = `out.${ext}`;
  const scale = height > 0 ? ['-vf', `scale=-2:${height}`] : [];

  const progressCb = ({ progress }) => onProgress?.(Math.min(1, Math.max(0, progress)));
  ff.on('progress', progressCb);
  logLines = [];
  const t0 = performance.now();
  await ff.exec(['-i', inName, '-t', String(duration), ...scale, ...args(String(crf)), outName]);
  const ms = performance.now() - t0;
  ff.off('progress', progressCb);

  const data = await ff.readFile(outName);
  await ff.deleteFile(outName);
  // Chrome/Edge no reproducen MJPEG ni MPEG-4 Part 2: generamos una copia H.264 casi
  // sin pérdida (CRF 4) SOLO para verla. Conserva los artefactos del códec original;
  // las métricas y la descarga usan siempre el archivo real.
  const blob = new Blob([data.buffer], { type: { mp4: 'video/mp4', webm: 'video/webm', avi: 'video/x-msvideo' }[ext] });
  let preview = null;
  if (codec === 'mjpeg' || codec === 'mpeg4') {
    await ff.writeFile('prev_in.' + ext, data.slice()); // copia: writeFile transfiere el búfer al worker
    await ff.exec(['-i', 'prev_in.' + ext, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '4', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', 'preview.mp4']);
    preview = new Blob([(await ff.readFile('preview.mp4')).buffer], { type: 'video/mp4' });
    await ff.deleteFile('prev_in.' + ext);
    await ff.deleteFile('preview.mp4');
  }
  const fps = parseFloat(logLines.join('\n').match(/Video:.*?([\d.]+) fps/)?.[1]) || 25;
  return { fps, preview, blob, ext, ms };
}

// Métricas con referencia completa (Full Reference, Tema 1): comparamos original vs comprimido.
// scale2ref reescala el comprimido al tamaño del original para que sean comparables.
export function measure(...args) { return serial(() => _measure(...args)); }
async function _measure(file, compressedBlob, duration) {
  const ff = await loadFFmpeg();
  const inName = await mountInput(file);
  await ff.writeFile('cmp.bin', await fetchFile(compressedBlob));

  logLines = [];
  await ff.exec([
    '-t', String(duration), '-i', inName, '-i', 'cmp.bin',
    '-lavfi', '[1:v][0:v]scale2ref[d][r];[d]split[d1][d2];[r]split[r1][r2];[d1][r1]ssim;[d2][r2]psnr',
    '-an', '-f', 'null', '-',
  ]);
  await ff.deleteFile('cmp.bin');

  const text = logLines.join('\n');
  const ssim = parseFloat(text.match(/SSIM .*All:([\d.]+)/)?.[1]);
  const psnrRaw = text.match(/PSNR .*average:([\d.]+|inf)/)?.[1];
  const psnr = psnrRaw === 'inf' ? Infinity : parseFloat(psnrRaw);
  return { psnr, ssim };
}

// ---------------------------------------------------------------------------
//  Calidades de «Guardar sin conexión» (lo que ve el usuario en el reproductor)
// ---------------------------------------------------------------------------
export const SAVE_PRESETS = {
  video: [
    { id: 'alta', name: 'Alta', desc: 'Hasta 720p, H.264 + AAC 160 kbps', height: 720, crf: 23, audio: '160k' },
    { id: 'media', name: 'Media', desc: 'Hasta 480p, H.264 + AAC 128 kbps', height: 480, crf: 28, audio: '128k' },
    { id: 'ahorro', name: 'Ahorro de datos', desc: 'Hasta 360p, H.264 + AAC 96 kbps', height: 360, crf: 33, audio: '96k' },
  ],
  audio: [
    { id: 'alta', name: 'Alta', desc: 'AAC a 192 kbps', codec: 'aac', kbps: 192 },
    { id: 'estandar', name: 'Estándar', desc: 'AAC a 128 kbps', codec: 'aac', kbps: 128 },
    { id: 'ahorro', name: 'Ahorro de datos', desc: 'Opus a 64 kbps', codec: 'opus', kbps: 64 },
  ],
};

export function convert(...args) { return serial(() => _convert(...args)); }
async function _convert(file, media, preset, { limit } = {}, onProgress) {
  const ff = await loadFFmpeg();
  const inName = await mountInput(file);
  const cut = limit ? ['-t', String(limit)] : [];
  let args, ext, mime;
  if (media === 'audio') {
    if (preset.codec === 'opus') { ext = 'webm'; mime = 'audio/webm'; args = ['-c:a', 'libopus', '-b:a', `${preset.kbps}k`]; }
    else { ext = 'm4a'; mime = 'audio/mp4'; args = ['-c:a', 'aac', '-b:a', `${preset.kbps}k`]; }
    args = ['-vn', '-map_metadata', '0', ...args];
  } else {
    ext = 'mp4'; mime = 'video/mp4';
    // min(ih, altura): nunca se amplía un vídeo que ya es más pequeño
    args = ['-vf', `scale=-2:min(ih\\,${preset.height})`, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', String(preset.crf),
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', preset.audio, '-movflags', '+faststart'];
  }
  const outName = `save.${ext}`;
  const progressCb = ({ progress }) => onProgress?.(Math.min(1, Math.max(0, progress)));
  ff.on('progress', progressCb);
  logLines = [];
  const t0 = performance.now();
  try {
    const code = await ff.exec(['-i', inName, ...cut, ...args, outName]);
    if (code !== 0) throw new Error(logLines.slice(-3).join(' '));
  } finally {
    ff.off('progress', progressCb);
  }
  const data = await ff.readFile(outName);
  await ff.deleteFile(outName);
  return { blob: new Blob([data.buffer], { type: mime }), ext, mime, ms: performance.now() - t0 };
}

export function cancel() {
  if (!ffmpeg) return;
  ffmpeg.terminate();
  ffmpeg = null;
  queue = Promise.resolve();
}

// ---------------------------------------------------------------------------
//  Radiografía: lee los PAQUETES del flujo de vídeo con ffprobe, sin
//  decodificar ningún fotograma (por eso es rápido incluso con archivos grandes).
//  Devuelve la información del flujo y, por paquete: tiempo, tamaño y si es clave.
// ---------------------------------------------------------------------------
export function probeVideo(...args) { return serial(() => _probeVideo(...args)); }
async function _probeVideo(blob, { limit } = {}) {
  const ff = await loadProber();
  const inName = await mountInput(blob, ff);
  const interval = limit ? ['-read_intervals', `%+${limit}`] : [];

  await ff.ffprobe(['-v', 'error', '-select_streams', 'v:0', '-show_entries',
    'stream=codec_name,codec_long_name,profile,width,height,pix_fmt,avg_frame_rate,has_b_frames,bit_rate:format=duration,format_long_name,bit_rate',
    '-of', 'json', inName, '-o', 'info.json']);
  const info = JSON.parse(new TextDecoder().decode(await ff.readFile('info.json')));
  await ff.deleteFile('info.json');

  await ff.ffprobe(['-v', 'error', '-select_streams', 'v:0', ...interval, '-show_entries',
    'packet=pts_time,dts_time,size,flags', '-of', 'csv=p=0', inName, '-o', 'packets.csv']);
  const csv = new TextDecoder().decode(await ff.readFile('packets.csv'));
  await ff.deleteFile('packets.csv');

  const packets = [];
  for (const line of csv.split('\n')) {
    const [pts, dts, size, flags] = line.split(',');
    if (!size) continue;
    const t = parseFloat(pts !== 'N/A' ? pts : dts);
    if (Number.isFinite(t)) packets.push({ t, size: Number(size), key: flags?.startsWith('K') });
  }
  return { stream: info.streams?.[0] || {}, format: info.format || {}, packets };
}

// ---------------------------------------------------------------------------
//  Control de calidad: lo que mide una televisión antes de emitir
//   · Flujos: códecs, muestreo, canales, barrido (progresivo/entrelazado).
//   · Sonoridad con el filtro ebur128 de ffmpeg (ITU-R BS.1770 / EBU R128):
//     integrada, rango (LRA) y pico real con sobremuestreo.
//   · Niveles de vídeo con signalstats sobre los fotogramas clave (rápido):
//     Y mínima/máxima/media en el YUV ORIGINAL y % de píxeles fuera de rango.
// ---------------------------------------------------------------------------
export function qcScan(...args) { return serial(() => _qcScan(...args)); }
async function _qcScan(blob, { limit = 600, onStage } = {}) {
  onStage?.('Leyendo los flujos del archivo…');
  const pr = await loadProber();
  const probeName = await mountInput(blob, pr);
  await pr.ffprobe(['-v', 'error', '-show_entries',
    'stream=index,codec_type,codec_name,profile,sample_rate,channels,channel_layout,field_order,pix_fmt,bits_per_raw_sample,width,height:stream_disposition=attached_pic:format=format_name,duration,bit_rate',
    '-of', 'json', probeName, '-o', 'qc.json']);
  const info = JSON.parse(new TextDecoder().decode(await pr.readFile('qc.json')));
  await pr.deleteFile('qc.json');
  const ff = await loadFFmpeg();
  const inName = await mountInput(blob, ff);
  const audio = info.streams?.find((s) => s.codec_type === 'audio') || null;
  // Una carátula incrustada (MP3/M4A) aparece como flujo de vídeo de una sola imagen: no cuenta
  const video = info.streams?.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1) || null;

  let loudness = null;
  if (audio) {
    onStage?.('Midiendo la sonoridad (EBU R128)…');
    logLines = [];
    await ff.exec(['-t', '3600', '-i', inName, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-']);
    const text = logLines.join('\n');
    const sum = text.slice(text.lastIndexOf('Summary:'));
    const num = (re) => { const m = sum.match(re); return m ? parseFloat(m[1]) : null; };
    loudness = {
      I: num(/I:\s+(-?[\d.]+|-inf)\s+LUFS/),
      threshold: num(/Threshold:\s+(-?[\d.]+)\s+LUFS/),
      LRA: num(/LRA:\s+(-?[\d.]+)\s+LU/),
      TP: num(/Peak:\s+(-?[\d.]+|-inf)\s+dBFS/),
    };
  }

  let levels = null;
  if (video) {
    onStage?.('Midiendo los niveles de vídeo en los fotogramas clave…');
    logLines = [];
    await ff.exec(['-skip_frame', 'nokey', '-t', String(limit), '-i', inName, '-map', '0:v:0', '-vf', 'signalstats=stat=brng,metadata=print', '-an', '-f', 'null', '-']);
    levels = [];
    let cur = null;
    for (const line of logLines) {
      const f = line.match(/pts_time:([\d.]+)/);
      if (f) { cur = { t: parseFloat(f[1]) }; levels.push(cur); continue; }
      const m = line.match(/lavfi\.signalstats\.(YMIN|YMAX|YAVG|BRNG)=([\d.]+)/);
      if (m && cur) cur[m[1].toLowerCase()] = parseFloat(m[2]);
    }
    levels = levels.filter((l) => l.ymax != null);
  }
  return { format: info.format || {}, audio, video, loudness, levels };
}

// Corrige la sonoridad en dos pasadas: usa lo medido con ebur128 y aplica una
// ganancia lineal (loudnorm en modo lineal) hasta el objetivo del perfil.
export function fixLoudness(...args) { return serial(() => _fixLoudness(...args)); }
async function _fixLoudness(blob, { target, tp, measured, isVideo, sampleRate }, onProgress) {
  const ff = await loadFFmpeg();
  const inName = await mountInput(blob);
  const lra = Math.max(11, Math.ceil((measured.LRA || 0) + 1));
  const af = `loudnorm=I=${target}:TP=${tp}:LRA=${lra}:measured_I=${measured.I}:measured_TP=${measured.TP}:measured_LRA=${measured.LRA}:measured_thresh=${measured.threshold}:linear=true`;
  const ext = isVideo ? 'mp4' : 'm4a';
  const progressCb = ({ progress }) => onProgress?.(Math.min(1, Math.max(0, progress)));
  ff.on('progress', progressCb);
  try {
    await ff.exec(['-i', inName, ...(isVideo ? ['-map', '0:v:0', '-c:v', 'copy'] : ['-vn']), '-map', '0:a:0', '-af', af,
      '-ar', String(sampleRate || 48000), '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', `fixed.${ext}`]);
  } finally { ff.off('progress', progressCb); }
  const data = await ff.readFile(`fixed.${ext}`);
  await ff.deleteFile(`fixed.${ext}`);
  return { blob: new Blob([data.buffer], { type: isVideo ? 'video/mp4' : 'audio/mp4' }), ext };
}
