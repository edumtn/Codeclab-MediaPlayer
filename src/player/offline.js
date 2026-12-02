// ============================================================================
//  BIBLIOTECA SIN CONEXIÓN (IndexedDB) — responsable: Eduardo
// ----------------------------------------------------------------------------
//  Lo que se guarda con «Guardar sin conexión» queda en IndexedDB y vuelve a
//  aparecer en la biblioteca al abrir la app, aunque no haya red. Junto con el
//  service worker de la PWA cubre el requisito "Descarga".
//
//  TODO Eduardo:
//    [ ] Mostrar el espacio usado: navigator.storage.estimate()
//    [ ] Pedir almacenamiento persistente: navigator.storage.persist()
// ============================================================================
import { get, set, del, keys } from 'idb-keyval';
import { icon } from '../ui.js';

const PREFIX = 'media:';

// Campos que no sobreviven a una recarga (URL blob:) o que se recalculan
const VOLATILE = ['src', 'cover', 'hls', 'enriched', 'xray', 'palette', 'qc', 'qcResult'];

export async function saveItem(item) {
  const data = Object.fromEntries(Object.entries(item).filter(([k]) => !VOLATILE.includes(k)));
  if (item.cover) data.coverData = await (await fetch(item.cover)).blob();
  await set(PREFIX + item.id, { ...data, offline: true });
  item.offline = true;
}

export function downloadItem(item) {
  const url = URL.createObjectURL(item.blob);
  const ext = item.ext ? `.${item.ext}` : '';
  const name = item.label.includes('.') ? item.label : item.label + ext;
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function initOffline(player) {
  // Marca de «guardado» y botón de descarga para las copias
  player.on('render-item', ({ item, actions }) => {
    if (item.kind === 'copy' || item.kind === 'lab') {
      const dl = document.createElement('button');
      dl.className = 'icon';
      dl.innerHTML = icon.download;
      dl.title = dl.ariaLabel = 'Descargar archivo';
      dl.addEventListener('click', (e) => { e.stopPropagation(); downloadItem(item); });
      actions.append(dl);
    }
    if (item.offline) {
      const mark = document.createElement('span');
      mark.className = 'icon saved';
      mark.innerHTML = icon.saved;
      mark.title = 'Guardado sin conexión';
      actions.append(mark);
    }
  });

  player.on('remove', (item) => { if (item.offline) del(PREFIX + item.id); });
  player.on('restore', (item) => { if (item.offline) saveItem(item); }); // «Deshacer» tras quitar

  // Al arrancar, recuperar lo guardado
  for (const key of await keys()) {
    if (typeof key !== 'string' || !key.startsWith(PREFIX)) continue;
    const saved = await get(key);
    const { coverData, ...item } = saved;
    item.src = URL.createObjectURL(item.preview || item.blob);
    if (coverData) item.cover = URL.createObjectURL(coverData);
    item.enriched = !!coverData; // si no tenía carátula, se vuelven a leer las etiquetas
    player.add(item);
  }
}
