// ============================================================================
//  DESCARGA / MODO SIN CONEXIÓN — responsable: Eduardo
// ----------------------------------------------------------------------------
//  Guarda vídeos (locales o salidos del laboratorio) en IndexedDB para que
//  sigan en la lista al cerrar y volver a abrir la app, incluso sin red.
//  Junto con el service worker de la PWA cubre el requisito "Descarga".
//
//  Ya hecho: guardar en el navegador, descargar a disco los resultados del laboratorio.
//  TODO Eduardo:
//    [ ] Mostrar el espacio usado: navigator.storage.estimate()
//    [ ] Pedir almacenamiento persistente: navigator.storage.persist()
// ============================================================================
import { get, set, del, keys } from 'idb-keyval';
import { icon, toast } from '../ui.js';

const PREFIX = 'media:';

export async function initOffline(player) {
  // 1) Botones por elemento de la lista
  player.on('render-item', ({ item, actions }) => {
    if (!item.blob) return;

    if (item.kind === 'lab') {
      const dl = document.createElement('button');
      dl.className = 'icon';
      dl.innerHTML = icon.download;
      dl.title = dl.ariaLabel = 'Descargar archivo';
      dl.addEventListener('click', (e) => {
        e.stopPropagation();
        // Se descarga el archivo real del códec (no la copia de previsualización)
        const url = URL.createObjectURL(item.blob);
        const a = Object.assign(document.createElement('a'), { href: url, download: item.label });
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        a.click();
      });
      actions.append(dl);
    }

    const btn = document.createElement('button');
    btn.className = 'icon' + (item.offline ? ' saved' : '');
    btn.innerHTML = item.offline ? icon.saved : icon.save;
    btn.title = btn.ariaLabel = item.offline ? 'Guardado para usar sin conexión' : 'Guardar para usar sin conexión';
    btn.disabled = !!item.offline;
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const { src, ...data } = item; // las URL blob: no sobreviven a una recarga
      try {
        await set(PREFIX + item.id, data);
        item.offline = true;
        player.render();
        toast(`«${item.label}» guardado. Seguirá en la lista aunque cierres la app.`);
      } catch (err) {
        toast('No se ha podido guardar: el navegador no tiene espacio suficiente.', { type: 'error' });
      }
    });
    actions.append(btn);
  });

  // 2) Si se quita de la lista, borrarlo también de IndexedDB
  player.on('remove', (item) => { if (item.offline) del(PREFIX + item.id); });

  // 3) Al arrancar, recuperar lo guardado (después de registrar los listeners)
  for (const key of await keys()) {
    if (typeof key !== 'string' || !key.startsWith(PREFIX)) continue;
    const saved = await get(key);
    player.add({ ...saved, src: URL.createObjectURL(saved.preview || saved.blob), offline: true });
  }
}
