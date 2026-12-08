/**
 * Manual chunk assignment for Vite's rollup build.
 *
 * The entry bundle must stay ultra-light (<120 KB gzipped): every heavy PDF /
 * OCR engine lives in its own lazily-imported chunk so the landing page paints
 * in well under a second even on slow connections.
 */
export interface ChunkInput {
  id: string;
}

/** Lazy-loaded PDF rendering + manipulation engines (pdf.js / pdf-lib). */
const PDF_ENGINE_PACKAGES = new Set(['pdfjs-dist', 'pdf-lib']);
/** Client-side OCR engine (tesseract.js + its worker glue). */
const OCR_ENGINE_PACKAGES = new Set(['tesseract.js']);
/** ZIP archive writer used by split/export batch downloads. */
const ARCHIVE_PACKAGES = new Set(['jszip']);

/**
 * NOTE: framer-motion and @jspawn/qpdf-wasm are intentionally NOT
 * force-chunked. Both are reached exclusively through dynamic imports, and
 * force-grouping them pulls Vite's shared preload helper into the manual
 * chunk — which turns it into a static entry dependency and drags the
 * whole engine onto the landing page. Rollup's natural splitting keeps
 * dynamic-only packages lazy.
 */
const CHUNK_BY_PACKAGE: Array<[Set<string>, string]> = [
  [PDF_ENGINE_PACKAGES, 'pdf-engine'],
  [OCR_ENGINE_PACKAGES, 'ocr-engine'],
  [ARCHIVE_PACKAGES, 'archive'],
];

/**
 * Resolve the manual chunk name for a module id, or `undefined` to let Vite
 * place it (framework code travels with the entry; node_modules dedupe is
 * handled by Vite's defaults otherwise).
 *
 * Ids are absolute paths (e.g. `/app/node_modules/pdfjs-dist/build/pdf.mjs`),
 * sometimes nested via pnpm-style layouts, so matching uses
 * `/node_modules/<pkg>/` segment inclusion rather than prefix checks.
 */
export function manualChunk(id: string): string | undefined {
  if (!id.includes('node_modules')) return undefined;
  for (const [packages, chunk] of CHUNK_BY_PACKAGE) {
    for (const pkg of packages) {
      if (id.includes(`/node_modules/${pkg}/`)) return chunk;
    }
  }
  if (
    id.includes('/node_modules/react/') ||
    id.includes('/node_modules/react-dom/') ||
    id.includes('/node_modules/scheduler/')
  ) {
    return 'react-vendor';
  }
  return undefined;
}
