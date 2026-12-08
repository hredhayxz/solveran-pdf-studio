import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { manualChunk } from './src/build/chunking';
import { pwaManifest, pwaNavigateFallback, pwaRegisterType } from './src/build/pwa';
import type { ManifestOptions } from 'vite-plugin-pwa';

/**
 * Solveran PDF Studio — 100% client-side, offline-capable PWA.
 *
 * Bundle discipline: heavy engines (pdf.js, pdf-lib, qpdf-wasm, tesseract.js)
 * are code-split via `manualChunk` and only loaded through dynamic `import()`
 * when the user opens a tool, so the entry bundle stays under 120 KB gzipped.
 */
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // pdf.js runtime assets: CJK CMaps, standard fonts, and the image/qcms
    // WASM codecs, fetched on demand at runtime (same-origin).
    viteStaticCopy({
      targets: [
        {
          src: 'node_modules/pdfjs-dist/cmaps/*',
          dest: 'cmaps',
          rename: { stripBase: true },
        },
        {
          src: 'node_modules/pdfjs-dist/standard_fonts/*',
          dest: 'standard_fonts',
          rename: { stripBase: true },
        },
        {
          src: 'node_modules/pdfjs-dist/wasm/*',
          dest: 'wasm',
          rename: { stripBase: true },
        },
      ],
    }),
    VitePWA({
      registerType: pwaRegisterType,
      includeAssets: ['icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'],
      manifest: pwaManifest as ManifestOptions,
      workbox: {
        // Precache the whole app shell so the studio works fully offline.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,woff2,wasm}'],
        // WASM engines and the pdf.js worker chunk are large; still precache.
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: pwaNavigateFallback,
        navigateFallbackDenylist: [/^\/icons\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            // pdf.js runtime assets (CJK CMaps, standard fonts, image codecs):
            // cached after first use so CJK/scanned documents work offline too.
            urlPattern: /^\/(cmaps|standard_fonts|wasm)\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'pdfjs-assets',
              expiration: { maxEntries: 128, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Tesseract.js language data + wasm fetched from public CDNs on
            // first OCR use (tesseract.js defaults to tessdata.projectnaptha.com);
            // cached for offline reuse afterwards.
            urlPattern:
              /^https:\/\/(unpkg\.com|cdn\.jsdelivr\.net|tessdata\.projectnaptha\.com)\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'cdn-engines',
              expiration: { maxEntries: 16, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  build: {
    target: 'es2022',
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        manualChunks: manualChunk,
      },
    },
  },
  // The PDF worker graph contains dynamic imports (qpdf WASM loader), which
  // requires ES-module worker output — the IIFE default would hard-fail the
  // build and mismatch the client's `type: 'module'` spawn.
  worker: {
    format: 'es',
  },
});
