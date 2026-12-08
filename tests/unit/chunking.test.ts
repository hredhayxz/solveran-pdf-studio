import { describe, it, expect } from 'vitest';
import { manualChunk } from '../../src/build/chunking';

/**
 * Lazy-architecture contract: every heavy engine must land in its own chunk
 * so it is only fetched when a tool is actually opened. If a package name
 * changes upstream, this test catches the regression before the entry bundle
 * silently balloons past the 120 KB budget.
 */
describe('manual chunk assignment', () => {
  it('routes the PDF engine (pdf.js + pdf-lib) to its own lazy chunk', () => {
    expect(manualChunk('/app/node_modules/pdfjs-dist/build/pdf.mjs')).toBe('pdf-engine');
    expect(manualChunk('/app/node_modules/pdfjs-dist/web/pdf_viewer.mjs')).toBe('pdf-engine');
    expect(manualChunk('/app/node_modules/pdf-lib/cjs/pdf-lib.js')).toBe('pdf-engine');
  });

  it('routes the OCR engine to its own lazy chunk', () => {
    expect(manualChunk('/app/node_modules/tesseract.js/src/index.js')).toBe('ocr-engine');
  });

  it('routes the zip archiver to its own lazy chunk', () => {
    expect(manualChunk('/app/node_modules/jszip/dist/jszip.min.js')).toBe('archive');
  });

  it('lets Rollup split the animation runtime naturally (LazyMotion pattern)', () => {
    // Force-chunking framer-motion would pull the whole runtime into a
    // statically-imported chunk; the LazyMotion split relies on defaults.
    expect(manualChunk('/app/node_modules/framer-motion/dist/es/index.mjs')).toBeUndefined();
    expect(manualChunk('/app/node_modules/motion/dist/es/index.mjs')).toBeUndefined();
  });

  it('lets Rollup split the qpdf engine naturally (dynamic-import only)', () => {
    // Force-chunking @jspawn/qpdf-wasm would capture Vite's shared preload
    // helper and drag the whole engine into the initial payload.
    expect(manualChunk('/app/node_modules/@jspawn/qpdf-wasm/dist/qpdf.js')).toBeUndefined();
  });

  it('separates the React runtime from app code', () => {
    expect(manualChunk('/app/node_modules/react/index.js')).toBe('react-vendor');
    expect(manualChunk('/app/node_modules/react-dom/cjs/react-dom-client.js')).toBe('react-vendor');
    expect(manualChunk('/app/node_modules/scheduler/index.js')).toBe('react-vendor');
  });

  it('packages scoped packages by exact name only', () => {
    // A package that merely *contains* "pdfjs-dist" in its path must not leak.
    expect(manualChunk('/app/node_modules/some-pdfjs-dist-clone/index.js')).toBeUndefined();
  });

  it('leaves first-party app modules in the entry chunk', () => {
    expect(manualChunk('/app/src/App.tsx')).toBeUndefined();
    expect(manualChunk('/app/src/lib/theme.ts')).toBeUndefined();
  });

  it('leaves unrelated vendors to Vite defaults', () => {
    expect(manualChunk('/app/node_modules/lodash-es/lodash.js')).toBeUndefined();
  });

  it('never assigns a chunk based on non-node_modules paths', () => {
    expect(manualChunk('pdfjs-dist/build/pdf.mjs')).toBeUndefined();
  });
});
