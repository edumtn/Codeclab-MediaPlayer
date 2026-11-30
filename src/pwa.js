// ============================================================================
//  PWA: instalación, modo sin conexión y actualización — responsable: Eduardo
// ----------------------------------------------------------------------------
//  vite-plugin-pwa genera el service worker al hacer `npm run build`.
//  Cuando se publica una versión nueva aparece el aviso "Actualizar".
//  (En `npm run dev` el service worker no se activa; probarlo con
//   `npm run build && npm run preview`.)
// ============================================================================
import { registerSW } from 'virtual:pwa-register';
import { toast } from './ui.js';

export function initPWA() {
  const updateSW = registerSW({
    onNeedRefresh() {
      toast('Hay una versión nueva de CodecLab.', { action: 'Actualizar', onAction: () => updateSW(true), timeout: 0 });
    },
    onOfflineReady() {
      toast('CodecLab ya funciona sin conexión.');
    },
  });

  // Botón "Instalar app" (Chrome y Edge)
  const btn = document.getElementById('install-btn');
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    btn.hidden = false;
  });
  btn.addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    btn.hidden = true;
  });
}
