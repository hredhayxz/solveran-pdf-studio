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

export interface OcrWord {
  text: string;
  /** Bounding box in the rendered image's pixel space. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  confidence: number;
}

export interface OcrPageResult {
  pageNumber: number;
  text: string;
  /** Average word confidence 0–100 as reported by tesseract. */
  confidence: number;
  /** Word-level boxes, when the caller needs a searchable text layer. */
  words?: OcrWord[];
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

interface TesseractWord {
  text?: string;
  confidence?: number;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
}

interface TesseractRecognizeResult {
  data: {
    text: string;
    confidence: number;
    blocks?: Array<{
      paragraphs?: Array<{
        lines?: Array<{ words?: TesseractWord[] }>;
      }>;
    }> | null;
  };
}

type TesseractModule = {
  createWorker(
    language: string,
    oem?: number,
    options?: Record<string, unknown>,
  ): Promise<{
    recognize(
      image: unknown,
      options?: Record<string, unknown>,
      output?: Record<string, boolean>,
    ): Promise<TesseractRecognizeResult>;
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
    .catch((error: unknown) => {
      if (error instanceof Error && (error.name === 'PdfPasswordError' || error.name === 'PdfParseError')) {
        throw error;
      }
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
  // No option overrides: tesseract resolves its own worker/core/lang URLs
  // (pinned CDN paths). Passing `workerPath: undefined` used to overwrite the
  // default with undefined, and the worker died on importScripts('undefined').
  const worker = await tesseract.createWorker(language, 1, {});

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
      // `blocks` gives word-level boxes, which the searchable-layer builder
      // needs; the plain text output is unchanged.
      const result = await worker.recognize(dataUrl, {}, { blocks: true, text: true });
      const words: OcrWord[] = [];
      for (const block of result.data.blocks ?? []) {
        for (const paragraph of block.paragraphs ?? []) {
          for (const line of paragraph.lines ?? []) {
            for (const word of line.words ?? []) {
              const text = (word.text ?? '').trim();
              if (!text || !word.bbox) continue;
              words.push({
                text,
                x0: word.bbox.x0,
                y0: word.bbox.y0,
                x1: word.bbox.x1,
                y1: word.bbox.y1,
                confidence: word.confidence ?? 0,
              });
            }
          }
        }
      }
      pages.push({
        pageNumber: page,
        text: result.data.text ?? '',
        confidence: result.data.confidence ?? 0,
        ...(words.length > 0 ? { words } : {}),
      });
      options.onProgress?.((index + 1) / requested.length, page);
    }
    return { pages, text: assembleText(pages) };
  } finally {
    await worker.terminate().catch(() => undefined);
  }
}

/** Download helper for OCR text output. */
