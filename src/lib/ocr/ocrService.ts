import { renderPageToDataUrl } from '../convert/imageExportService';

/**
 * Client-side OCR via tesseract.js: pages are rastered in the browser and
 * recognized in tesseract's own Web Worker (never the main thread). The
 * language data + WASM come from public CDNs on first use and are cached
 * by the service worker (CacheFirst, `cdn-engines`) for offline reuse.
 *
 * tesseract.js is loaded lazily; tests mock the module and mock rendering,
 * so the orchestration/assembly logic runs fully in CI.
 */

export interface OcrOptions {
  /** BCP-47-ish tesseract language code (default 'eng'). */
  language?: string;
  /** Password for encrypted source documents. */
  password?: string;
  /** 1-based page selection; defaults to every page. */
  pages?: number[];
  /** Optional total rotation to raster with before OCR. */
  rotation?: number;
  /** Render scale for the raster fed to tesseract (default 2). */
  scale?: number;
  /** Progress callback 0–1 per page. */
  onProgress?: (progress: number, pageNumber: number) => void;
}

export interface OcrPageResult {
  pageNumber: number;
  text: string;
  /** Average word confidence 0–100 as reported by tesseract. */
  confidence: number;
}

export interface OcrResult {
  pages: OcrPageResult[];
  /** Combined text with page separators. */
  text: string;
}

/** Assemble per-page results into a single TXT payload. */
export function assembleText(pages: OcrPageResult[]): string {
  return pages
    .map((page) => `--- Page ${page.pageNumber} ---\n${page.text.trim()}`)
    .join('\n\n');
}

interface TesseractRecognizeResult {
  data: { text: string; confidence: number };
}

type TesseractModule = {
  createWorker(
    language: string,
    oem?: number,
    options?: Record<string, unknown>,
  ): Promise<{
    recognize(image: unknown): Promise<TesseractRecognizeResult>;
    terminate(): Promise<unknown>;
  }>;
};

async function loadTesseract(): Promise<TesseractModule> {
  return import('tesseract.js') as unknown as Promise<TesseractModule>;
}

export async function recognizePdf(
  bytes: Uint8Array,
  options: OcrOptions = {},
  /** Dependency injection for tests (browser-only render). */
  render: typeof renderPageToDataUrl = renderPageToDataUrl,
): Promise<OcrResult> {
  const info = await import('../pdf/pdfDocumentService')
    .then((service) =>
      service.getDocumentInfo(bytes, ...(options.password !== undefined ? [options.password] : [])),
    )
    .catch(() => {
      throw new Error('Not a readable PDF — cannot run OCR.');
    });

  const pageCount = info.pageCount;
  const requested = options.pages ?? Array.from({ length: pageCount }, (_, i) => i + 1);
  if (requested.length === 0) {
    throw new Error('Select at least one page to recognize.');
  }
  for (const page of requested) {
    if (page < 1 || page > pageCount) {
      throw new RangeError(`Page ${page} is outside this document (1–${pageCount}).`);
    }
  }

  const language = options.language ?? 'eng';
  const scale = options.scale ?? 2;
  const tesseract = await loadTesseract();
  const worker = await tesseract.createWorker(language, 1, {
    // Keep tesseract's own worker pool at 1 — OCR is sequential per page.
    workerPath: undefined,
    logger: undefined,
  });

  try {
    const pages: OcrPageResult[] = [];
    for (const [index, page] of requested.entries()) {
      options.onProgress?.(index / requested.length, page);
      const dataUrl = await render(bytes, page, {
        format: 'png',
        scale,
        ...(options.rotation !== undefined ? { rotation: options.rotation } : {}),
        ...(options.password !== undefined ? { password: options.password } : {}),
      });
      const result = await worker.recognize(dataUrl);
      pages.push({
        pageNumber: page,
        text: result.data.text ?? '',
        confidence: result.data.confidence ?? 0,
      });
      options.onProgress?.((index + 1) / requested.length, page);
    }
    return { pages, text: assembleText(pages) };
  } finally {
    await worker.terminate().catch(() => undefined);
  }
}

/** Download helper for OCR text output. */
export function downloadText(text: string, filename: string): void {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.txt') ? filename : `${filename}.txt`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
