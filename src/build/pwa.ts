import type { ManifestOptions } from 'vite-plugin-pwa';

/**
 * PWA identity + offline strategy shared between the Vite build config and
 * tests. The service worker pre-caches the entire app shell so every tool
 * keeps working with zero connectivity once installed.
 */
export const pwaRegisterType = 'autoUpdate';

export const pwaNavigateFallback = '/index.html';

export const pwaManifest: Partial<ManifestOptions> = {
  id: '/',
  name: 'Solveran PDF Studio',
  short_name: 'PDF Studio',
  description:
    'Private, offline-capable PDF editor and all-in-one PDF toolkit. Zero uploads — everything runs locally in your browser.',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  orientation: 'any',
  background_color: '#ffffff',
  theme_color: '#0b57d0',
  categories: ['productivity', 'utilities'],
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
