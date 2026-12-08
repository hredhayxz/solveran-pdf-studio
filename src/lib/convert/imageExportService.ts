
/**
 * PDF → images: render pages at high DPI (browser canvas) and package as a
 * ZIP. The canvas raster step is isolated in `renderPageToDataUrl` so tests
 * can mock rendering while the packaging/naming/selection logic runs for
 * real (JSZip) in CI.
 */

export type ImageFormat = 'png' | 'jpeg';

export interface ImagePageRequest {
  /** Source document bytes for THIS page (multi-document aware). */
  bytes: Uint8Array;
  /** 1-based page number within that source document. */
  pageNumber: number;
  /** TOTAL rotation to raster with (defaults to the source's intrinsic). */
  rotation?: number;
}

export interface ImageExportOptions {
  format?: ImageFormat;
  quality?: number;
  scale?: number;
  password?: string;
  /** 1-based page selection when exporting from raw PDF bytes. */
  pages?: number[];
}

export interface ImageExportResult {
  zip: Uint8Array;
  count: number;
  /** Editor positions skipped because they are blank pages. */
  skippedBlanks: number;
  names: string[];
}

const MIME: Record<ImageFormat, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
};

const EXTENSION: Record<ImageFormat, string> = {
  png: 'png',
  jpeg: 'jpg',
};

export function clampQuality(quality: number | undefined): number {
  if (quality === undefined) return 0.92;
  return Math.min(1, Math.max(0.1, quality));
}

export function clampScale(scale: number | undefined): number {
  if (scale === undefined) return 2;
  return Math.min(4, Math.max(1, scale));
}

/**
 * Browser-only: raster one page via pdf.js into a data URL. Throws in
 * environments without canvas (node/vitest), where tests mock this fn.
 */
export interface RenderPageOptions {
  format: ImageFormat;
  scale: number;
  /** JPEG quality 0.1–1 (PNG ignores it). */
  quality?: number;
  password?: string;
  /** TOTAL rotation (intrinsic /Rotate + user extra); replaces the default. */
  rotation?: number;
}

export async function renderPageToDataUrl(
  bytes: Uint8Array,
  pageNumber: number,
  options: RenderPageOptions,
): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs').then(
    (m) => m,
    () => import('pdfjs-dist'),
  );
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    ...(options.password !== undefined ? { password: options.password } : {}),
    // Runtime assets (vite-plugin-static-copy): JBIG2/JPEG2000 scans and
    // CJK documents render blank/garbled without them.
    ...(typeof process !== 'undefined' && process.versions?.node
      ? {}
      : {
          cMapUrl: '/cmaps/',
          standardFontDataUrl: '/standard_fonts/',
          wasmUrl: '/wasm/',
        }),
  });
  let doc: Awaited<typeof task.promise> | null = null;
  try {
    doc = await task.promise;
    const pageCount = doc.numPages;
    if (pageNumber < 1 || pageNumber > pageCount) {
      throw new RangeError(`Page ${pageNumber} is outside this document (1–${pageCount}).`);
    }
    const pdfPage = await doc.getPage(pageNumber);
    const viewport = pdfPage.getViewport({
      scale: options.scale,
      ...(options.rotation !== undefined
        ? { rotation: options.rotation as 0 | 90 | 180 | 270 }
        : {}),
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is unavailable in this environment.');
    if (options.format === 'jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    await pdfPage.render({ canvas, canvasContext: ctx, viewport } as Parameters<typeof pdfPage.render>[0]).promise;
    return canvas.toDataURL(MIME[options.format], options.format === 'jpeg' ? clampQuality(options.quality) : undefined);
  } finally {
    await task.destroy().catch(() => undefined);
  }
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function exportPagesAsImages(
  input: Uint8Array | ImagePageRequest[],
  options: ImageExportOptions = {},
  /** Dependency injection for tests. */
  render: typeof renderPageToDataUrl = renderPageToDataUrl,
): Promise<ImageExportResult> {
  const format: ImageFormat = options.format ?? 'png';
  const scale = clampScale(options.scale);
  const quality = clampQuality(options.quality);
  const password = options.password;

  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const names: string[] = [];
  let skippedBlanks = 0;

  if (input instanceof Uint8Array) {
    const { getDocumentInfo } = await import('../pdf/pdfDocumentService');
    const info = await getDocumentInfo(input, ...(password !== undefined ? [password] : []));
    const pageCount = info.pageCount;
    const requested = options.pages ?? Array.from({ length: pageCount }, (_, i) => i + 1);
    if (requested.length === 0) {
      throw new Error('Select at least one page to export.');
    }
    for (const pageNumber of requested) {
      if (pageNumber < 1 || pageNumber > pageCount) {
        throw new RangeError(`Page ${pageNumber} is outside this document (1–${pageCount}).`);
      }
    }
    for (const pageNumber of requested) {
      const dataUrl = await render(input, pageNumber, {
        format,
        scale,
        quality,
        ...(password !== undefined ? { password } : {}),
      });
      const name = `page-${String(pageNumber).padStart(3, '0')}.${EXTENSION[format]}`;
      zip.file(name, dataUrlToBytes(dataUrl));
      names.push(name);
    }
  } else {
    if (input.length === 0) {
      throw new Error('Select at least one page to export.');
    }
    for (const [index, pageRequest] of input.entries()) {
      if (!pageRequest.bytes || pageRequest.bytes.length === 0) {
        // Blank editor page: nothing to raster.
        skippedBlanks += 1;
        continue;
      }
      const dataUrl = await render(pageRequest.bytes, pageRequest.pageNumber, {
        format,
        scale,
        quality,
        ...(pageRequest.rotation !== undefined ? { rotation: pageRequest.rotation } : {}),
        ...(password !== undefined ? { password } : {}),
      });
      const name = `page-${String(index + 1).padStart(3, '0')}.${EXTENSION[format]}`;
      zip.file(name, dataUrlToBytes(dataUrl));
      names.push(name);
    }
  }

  const archive = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return { zip: archive, count: names.length, skippedBlanks, names };
}

/** Download helper for image ZIPs. */
export function downloadZip(bytes: Uint8Array, filename: string): void {
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/zip',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.zip') ? filename : `${filename}.zip`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
