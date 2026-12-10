/**
 * pdf.js document service — open, inspect, extract text, and measure pages.
 *
 * Environment strategy (mirrors qpdfModule.ts):
 * - No DOM/window access at module top level, so the module evaluates on the
 *   browser main thread, inside the PDF Web Worker, and under vitest alike.
 * - pdf.js v6 ships two builds: the standard build requires `Promise.try`
 *   (Node >= 24), the `legacy` build polyfills it. Node-like runtimes (this
 *   repo's CI runs Node 22) load the legacy build; browsers load the standard
 *   build. Both expose the identical API surface, so `loadPdfjs()` types them
 *   as one module.
 * - `getDocument` takes ownership of the buffer it is handed (the underlying
 *   ArrayBuffer is transferred to the worker and detached), so `withDocument`
 *   always hands pdf.js a private copy — callers' Uint8Arrays stay usable.
 *
 * Errors are normalized to the shared typed errors from ./types:
 * password problems → PdfPasswordError, malformed input → PdfParseError,
 * invalid scale → native RangeError.
 */

import { GlobalWorkerOptions, PasswordResponses } from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { PdfMetadata } from './types';
import { PdfPasswordError, PdfParseError } from './types';

/** True when running under Node (vitest, CLI tooling) rather than a browser. */
export function isRunningInNode(): boolean {
  return typeof process !== 'undefined' && !!process.versions?.node;
}

type PdfJsModule = typeof import('pdfjs-dist');

let pdfjsModulePromise: Promise<PdfJsModule> | null = null;

/**
 * Lazily load pdf.js once per runtime: the legacy build under Node (the
 * standard build there crashes on `Promise.try` with Node < 24), the standard
 * build in browsers. Always awaits worker configuration before returning so
 * the very first `getDocument()` call never races `GlobalWorkerOptions.workerSrc`.
 */
export function loadPdfjs(): Promise<PdfJsModule> {
  pdfjsModulePromise ??= (async () => {
    const mod = (isRunningInNode()
      ? await import('pdfjs-dist/legacy/build/pdf.mjs')
      : await import('pdfjs-dist')) as PdfJsModule;
    await configurePdfWorker(mod);
    return mod;
  })();
  return pdfjsModulePromise;
}

let workerConfigured = false;
let resolvedWorkerSrc: string | null = null;

/**
 * Point pdf.js at its worker bundle so browsers run parsing off the main
 * thread. Idempotent; a no-op under Node where pdf.js uses its fake worker.
 * Never throws — if worker setup fails, pdf.js falls back to main-thread
 * execution on its own.
 */
export async function configurePdfWorker(target?: PdfJsModule): Promise<void> {
  if (isRunningInNode()) return;
  if (!workerConfigured) {
    workerConfigured = true;
    try {
      // Vite statically rewrites `…?url` imports into hashed asset URLs at
      // build time — the only pattern it resolves for worker bundles. A bare
      // `new URL(specifier, import.meta.url)` stays unresolved and 404s.
      const mod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      resolvedWorkerSrc = mod.default;
      GlobalWorkerOptions.workerSrc = resolvedWorkerSrc;
    } catch {
      // Never throw: an unusable workerSrc only degrades pdf.js to its fake worker.
    }
  }
  if (resolvedWorkerSrc && target?.GlobalWorkerOptions) {
    target.GlobalWorkerOptions.workerSrc = resolvedWorkerSrc;
  }
}

/** Standard pdf.js `getDocument()` options (buffer copy, optional password, runtime assets). */
export function pdfDocumentOptions(bytes: Uint8Array, password?: string) {
  return {
    data: bytes.slice(),
    ...(password !== undefined ? { password } : {}),
    // Runtime assets (vite-plugin-static-copy emits them at these paths).
    // Without them: JBIG2/JPEG2000 scanned pages render blank and CJK
    // predefined-CMap text extracts garbled. Node/vitest omits them.
    ...(isRunningInNode()
      ? {}
      : {
          cMapUrl: '/cmaps/',
          standardFontDataUrl: '/standard_fonts/',
          wasmUrl: '/wasm/',
        }),
  };
}

const PASSWORD_REQUIRED_MESSAGE = 'Password required to open this PDF';
const PASSWORD_INCORRECT_MESSAGE = 'Incorrect password — please try again';

/**
 * Raised when a 2D canvas context cannot be obtained (jsdom, headless CI
 * without a canvas backend, node). A subclass of Error so callers can catch
 * it with plain `instanceof Error` semantics.
 */
class CanvasUnavailableError extends Error {
  constructor() {
    super('Canvas 2D context is unavailable in this environment');
    this.name = 'CanvasUnavailableError';
  }
}

/**
 * Map a pdf.js failure to the service's typed errors.
 *
 * Exceptions are matched by `error.name` rather than `instanceof` on purpose:
 * Node tests run the legacy build while the static import is the standard
 * build — two distinct class identities for the same exception shape, so
 * instanceof checks would silently miss.
 */
function toServiceError(error: unknown): Error {
  if (error instanceof Error) {
    if (error.name === 'PasswordException') {
      const code = (error as { code?: unknown }).code;
      return code === PasswordResponses.INCORRECT_PASSWORD
        ? new PdfPasswordError(PASSWORD_INCORRECT_MESSAGE)
        : new PdfPasswordError(PASSWORD_REQUIRED_MESSAGE);
    }
    if (error.name === 'InvalidPDFException') {
      return new PdfParseError();
    }
    return new PdfParseError(`Unable to open this PDF: ${error.message}`);
  }
  return new PdfParseError();
}

/** Errors the service itself threw must pass through unwrapped. */
function isServiceError(error: unknown): boolean {
  return (
    error instanceof PdfPasswordError ||
    error instanceof PdfParseError ||
    error instanceof RangeError ||
    error instanceof CanvasUnavailableError
  );
}

/**
 * Open the document, run `fn` with the proxy, and always tear the loading
 * task down again (pdf.js v6 exposes teardown on the loading task, not on
 * the document proxy).
 */
async function withDocument<T>(
  bytes: Uint8Array,
  password: string | undefined,
  fn: (doc: PDFDocumentProxy) => Promise<T>,
): Promise<T> {
  if (bytes.length === 0) {
    throw new PdfParseError('The file is empty');
  }
  const pdfjs = await loadPdfjs();
  // pdf.js transfers (detaches) the buffer it is handed — give it a private
  // copy so the caller's Uint8Array stays readable after this call returns.
  const task = pdfjs.getDocument(pdfDocumentOptions(bytes, password));
  let doc: PDFDocumentProxy;
  try {
    doc = await task.promise;
  } catch (error) {
    // Destruction of a half-opened task must not mask the load failure.
    void task.destroy().catch(() => undefined);
    throw toServiceError(error);
  }
  try {
    return await fn(doc);
  } catch (error) {
    if (isServiceError(error)) throw error;
    throw toServiceError(error);
  } finally {
    await task.destroy().catch(() => undefined);
  }
}

/** Fetch a 1-based page, rejecting non-integers and out-of-range numbers. */
async function loadPageInRange(doc: PDFDocumentProxy, pageNumber: number): Promise<PDFPageProxy> {
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > doc.numPages) {
    throw new PdfParseError(
      `Page ${pageNumber} is outside this document — valid pages are 1 to ${doc.numPages}.`,
    );
  }
  return doc.getPage(pageNumber);
}

async function pageText(page: PDFPageProxy): Promise<string> {
  const content = await page.getTextContent();
  return content.items
    .map((item) => ('str' in item ? item.str : ''))
    .join(' ')
    .trim();
}

/**
 * Read document metadata: page count, per-page rendered sizes (viewport
 * dims at scale 1, so 90°/270° pages report swapped width/height) with the
 * page's own rotation in degrees, plus optional Title/Author and the PDF
 * version identifier (e.g. "1.7").
 */
export async function getDocumentInfo(bytes: Uint8Array, password?: string): Promise<PdfMetadata> {
  return withDocument(bytes, password, async (doc) => {
    const pageSizes: PdfMetadata['pageSizes'] = [];
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      pageSizes.push({ width: viewport.width, height: viewport.height, rotation: page.rotate });
    }

    let title: string | undefined;
    let author: string | undefined;
    let version: string | undefined;
    try {
      const { info } = await doc.getMetadata();
      const entries = info as { Title?: unknown; Author?: unknown; PDFFormatVersion?: unknown };
      if (typeof entries.Title === 'string' && entries.Title.length > 0) title = entries.Title;
      if (typeof entries.Author === 'string' && entries.Author.length > 0) author = entries.Author;
      if (typeof entries.PDFFormatVersion === 'string' && entries.PDFFormatVersion.length > 0) {
        version = entries.PDFFormatVersion;
      }
    } catch {
      // The info dictionary is optional; geometry above is still valid.
    }

    return { pageCount: doc.numPages, pageSizes, title, author, version };
  });
}

/** Extract a single page's text (1-based page number), items joined by spaces. */
export async function extractPageText(
  bytes: Uint8Array,
  pageNumber: number,
  password?: string,
): Promise<string> {
  return withDocument(bytes, password, async (doc) => {
    const page = await loadPageInRange(doc, pageNumber);
    return pageText(page);
  });
}

/** Extract every page's text as one string per page, in document order. */
export async function extractAllText(bytes: Uint8Array, password?: string): Promise<string[]> {
  return withDocument(bytes, password, async (doc) => {
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      pages.push(await pageText(page));
    }
    return pages;
  });
}

const MIN_SCALE = 0.1;
const MAX_SCALE = 8;

function assertValidScale(scale: number): void {
  if (!Number.isFinite(scale) || scale < MIN_SCALE || scale > MAX_SCALE) {
    throw new RangeError(
      `Scale must be a finite number between ${MIN_SCALE} and ${MAX_SCALE}, got ${scale}.`,
    );
  }
}

/**
 * Rendered page dimensions at a given zoom level — pure viewport math with
 * no canvas involvement, so it is testable in Node.
 */
export async function computeRenderedSize(
  bytes: Uint8Array,
  pageNumber: number,
  scale: number,
  password?: string,
): Promise<{ width: number; height: number }> {
  assertValidScale(scale);
  return withDocument(bytes, password, async (doc) => {
    const page = await loadPageInRange(doc, pageNumber);
    const viewport = page.getViewport({ scale });
    return { width: viewport.width, height: viewport.height };
  });
}

/**
 * Render one page onto a canvas at the requested scale. The canvas is sized
 * to the viewport dimensions before pdf.js draws into it.
 *
 * Environments without a canvas backend (jsdom, headless CI) fail fast with
 * a clear CanvasUnavailableError instead of a cryptic pdf.js crash.
 */
export async function renderPageToCanvas(
  bytes: Uint8Array,
  pageNumber: number,
  canvas: HTMLCanvasElement | OffscreenCanvas,
  scale = 2,
  password?: string,
): Promise<{ width: number; height: number }> {
  assertValidScale(scale);
  const context = canvas.getContext('2d');
  if (!context) {
    throw new CanvasUnavailableError();
  }
  return withDocument(bytes, password, async (doc) => {
    const page = await loadPageInRange(doc, pageNumber);
    const viewport = page.getViewport({ scale });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    // pdf.js v6 types declare only the DOM 2D context, but its CanvasGraphics
    // consumes only the standard 2D-context API that OffscreenCanvas shares.
    const renderTask = page.render({
      canvas: null,
      canvasContext: context as CanvasRenderingContext2D,
      viewport,
    });
    await renderTask.promise;
    return { width: viewport.width, height: viewport.height };
  });
}
