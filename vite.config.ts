import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './', // works at a domain root and under a GitHub Pages sub-path
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest: {
        name: 'Binaural',
        short_name: 'Binaural',
        description: 'Recycling, by ear. Hears what your rubbish is made of, entirely on your phone.',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#07080A',
        theme_color: '#07080A',
        categories: ['utilities', 'lifestyle'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Everything, models included, is cached on first visit so the app then works offline.
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,json,bin,wasm,wav,binaural}'],
        globIgnores: ['**/*threaded-simd.wasm'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30000 },
});
