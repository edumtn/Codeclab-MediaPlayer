// ============================================================================
//  METADATOS Y MINIATURAS — responsable: Eduardo
// ----------------------------------------------------------------------------
//  - Lee las etiquetas del propio archivo (ID3 en MP3, átomos en MP4/M4A,
//    Vorbis comments en OGG/FLAC…) con music-metadata: título, artista,
//    álbum y carátula, además de datos técnicos (códec, bitrate, muestreo).
//  - Para los vídeos genera una miniatura capturando un fotograma.
// ============================================================================
import { parseBlob } from 'music-metadata';

const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|weba)$/i;

export function isAudioFile(file) {
  return file.type.startsWith('audio/') || AUDIO_EXT.test(file.name);
}

// Devuelve { title, artist, album, year, cover (URL), tech: {...} } o null
export async function readTags(file) {
  try {
    const mm = await parseBlob(file, { duration: false, skipCovers: false });
    const c = mm.common, f = mm.format;
    let cover = null;
    if (c.picture?.length) {
      const pic = c.picture[0];
      cover = URL.createObjectURL(new Blob([pic.data], { type: pic.format }));
    }
    return {
      title: c.title || null,
      artist: c.artist || null,
      album: c.album || null,
      year: c.year || null,
      cover,
      tech: {
        container: f.container || null,
        codec: f.codec || null,
        bitrate: f.bitrate || null,
        sampleRate: f.sampleRate || null,
        channels: f.numberOfChannels || null,
        bitsPerSample: f.bitsPerSample || null,
        lossless: f.lossless ?? null,
      },
    };
  } catch {
    return null; // formato sin etiquetas legibles: no es un error para el usuario
  }
}

// Captura un fotograma (al 10 % de la duración) como miniatura JPEG
export function videoThumbnail(src) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true;
    v.preload = 'metadata';
    v.crossOrigin = 'anonymous';
    const done = (url) => { v.removeAttribute('src'); v.load(); resolve(url); };
    v.onloadedmetadata = () => { v.currentTime = Math.min(5, (v.duration || 10) * 0.1); };
    v.onseeked = () => {
      const c = document.createElement('canvas');
      c.width = 192;
      c.height = Math.round(192 * (v.videoHeight / v.videoWidth || 9 / 16));
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      done(c.toDataURL('image/jpeg', 0.7));
    };
    v.onerror = () => done(null);
    setTimeout(() => done(null), 8000);
    v.src = src;
  });
}
