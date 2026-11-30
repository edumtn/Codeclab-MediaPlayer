// ============================================================================
//  PWA: instalación, modo sin conexión y actualización — responsable: Eduardo
// ----------------------------------------------------------------------------
//  vite-plugin-pwa genera el service worker al hacer `npm run build`.
//  Cuando se publica una versión nueva, aparece el aviso "Actualizar".
//  (En `npm run dev` el service worker no se activa; probarlo con
//   `npm run build && npm run preview`.)
// ============================================================================
import { registerSW } from 'virtual:pwa-register';

export function initPWA() {
  const banner = document.getElementById('update-banner');
  const updateSW = registerSW({
    onNeedRefresh() { banner.hidden = false; },
    onOfflineReady() { console.log('CodecLab listo para funcionar sin conexión'); },
  });
  document.getElementById('update-btn').addEventListener('click', () => updateSW(true));
}
