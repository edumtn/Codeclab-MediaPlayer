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
// ============================================================================
import { FFmpeg, FFFSType } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
import coreURL from '@ffmpeg/core?url';
import wasmURL from '@ffmpeg/core/wasm?url';

let ffmpeg = null;
let logLines = [];
let mountedFile = null;

// El vídeo de entrada NO se copia a la memoria de WebAssembly (límite ~2 GB):
// se monta con WORKERFS y ffmpeg lo lee del disco por trozos, según lo necesita.
// Así funcionan vídeos de varios GB.
async function mountInput(file) {
  const ff = await loadFFmpeg();
  if (mountedFile !== file) {
    if (mountedFile) await ff.unmount('/input');
    else await ff.createDir('/input');
    await ff.mount(FFFSType.WORKERFS, { files: [file] }, '/input');
    mountedFile = file;
  }
  return `/input/${file.name}`;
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

export async function compress(file, { codec, crf, height, duration }, onProgress) {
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
export async function measure(file, compressedBlob, duration) {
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
