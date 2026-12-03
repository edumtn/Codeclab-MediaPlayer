import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // ffmpeg.wasm usa un Web Worker propio: Vite no debe pre-empaquetarlo.
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'] },
  plugins: [
    VitePWA({
      registerType: 'prompt', // avisamos al usuario cuando hay versión nueva (requisito "actualización")
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'CodecLab Player',
        short_name: 'CodecLab',
        description: 'Reproductor de música, vídeo y streaming que muestra lo que lleva dentro cada archivo',
        theme_color: '#14161b',
        background_color: '#14161b',
        display: 'standalone',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg}'],
        // El núcleo de ffmpeg (.wasm, ~30 MB) se cachea la primera vez que se usa,
        // así el laboratorio también funciona sin conexión después.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.endsWith('.wasm'),
            handler: 'CacheFirst',
            options: { cacheName: 'ffmpeg-core', expiration: { maxEntries: 2 } },
          },
        ],
      },
    }),
  ],
});
