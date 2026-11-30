// ============================================================================
//  DESCARGA / MODO SIN CONEXIÓN — responsable: Eduardo
// ----------------------------------------------------------------------------
//  Guarda vídeos (locales o salidos del laboratorio) en IndexedDB para que
//  sigan en la lista al cerrar y volver a abrir la app, incluso sin red.
//  Junto con el service worker de la PWA cubre el requisito "Descarga".
//
//  TODO Eduardo:
//    [ ] Botón "Descargar" para guardar a disco el vídeo comprimido (<a download>)
//    [ ] Mostrar espacio usado: navigator.storage.estimate()
//    [ ] Pedir almacenamiento persistente: navigator.storage.persist()
// ============================================================================
import { get, set, del, keys } from 'idb-keyval';

const PREFIX = 'media:';

export async function initOffline(player) {
  // 1) Añadir botón 💾 a cada elemento que tenga blob y no esté guardado
  player.on('render-item', ({ item, li }) => {
    if (!item.blob) return;
    const btn = document.createElement('button');
    btn.textContent = item.offline ? '✓' : '💾';
    btn.title = item.offline ? 'Guardado para usar sin conexión' : 'Guardar para usar sin conexión';
    btn.disabled = !!item.offline;
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const { src, ...data } = item; // las URL blob: no sobreviven a una recarga
      await set(PREFIX + item.id, data);
      item.offline = true;
      player.render();
    });
    li.append(btn);
  });

  // 2) Si se quita de la lista, borrarlo también de IndexedDB
  player.on('remove', (item) => { if (item.offline) del(PREFIX + item.id); });

  // 3) Al arrancar, recuperar lo guardado (después de registrar los listeners)
  for (const key of await keys()) {
    if (typeof key !== 'string' || !key.startsWith(PREFIX)) continue;
    const saved = await get(key);
    player.add({ ...saved, src: URL.createObjectURL(saved.blob), offline: true });
  }
}
