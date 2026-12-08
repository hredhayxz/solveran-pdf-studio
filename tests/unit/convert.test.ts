import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { exportPagesAsImages, clampQuality, clampScale } from '../../src/lib/convert/imageExportService';
import { imagesToPdf, normalizeImages, sniffImageFormat } from '../../src/lib/convert/imageImportService';
import { assembleText, recognizePdf } from '../../src/lib/ocr/ocrService';
import type { OcrPageResult } from '../../src/lib/ocr/ocrService';
import { createSimplePdf } from '../utils/pdfFixtures';

/** Base64 → in-realm Uint8Array (a cross-realm Buffer fails pdf-lib's instanceof checks). */
function fromBase64(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

/** 1×1 transparent PNG (magic + IHDR verified by the sniffer). */
const TINY_PNG = fromBase64(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
);

/** Minimal JPEG (SOF0 with 2×1 dims) — just enough for the dimension parser. */
const TINY_JPEG = Uint8Array.from([
  0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x02, 0x03, 0x01, 0x11, 0x00, 0x02,
  0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xd9,
]);

describe('image format sniffing', () => {
  it('recognizes PNG / JPEG / WebP signatures', () => {
    expect(sniffImageFormat(TINY_PNG)).toBe('png');
    expect(sniffImageFormat(TINY_JPEG)).toBe('jpeg');
    const webp = Uint8Array.from([
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x00, 0x00,
    ]);
    expect(sniffImageFormat(webp)).toBe('webp');
    expect(sniffImageFormat(new Uint8Array([1, 2, 3, 4]))).toBe('unknown');
  });
});

describe('image → PDF', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('wraps two PNGs into a two-page PDF (fit preset)', async () => {
    const bytes = await imagesToPdf(
      [
        { bytes: TINY_PNG, name: 'a.png' },
        { bytes: TINY_PNG, name: 'b.png' },
      ],
      { pageSize: 'fit', margin: 10 },
    );
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);
    // fit: page = image + 2×margin on each axis (1px image at 72dpi units —
    // pdf-lib image sizes are in points, 1px → 0.75pt? pdf-lib uses px=pt 1:1)
    const page = doc.getPage(0);
    expect(page.getWidth()).toBeGreaterThan(10);
  });

  it('sizes A4 pages with orientation auto for landscape images', async () => {
    // 2×1 JPEG → landscape auto-selection
    const bytes = await imagesToPdf([{ bytes: TINY_JPEG, name: 'wide.jpg' }], {
      pageSize: 'a4',
      margin: 24,
    });
    const doc = await PDFDocument.load(bytes);
    const page = doc.getPage(0);
    expect(page.getWidth()).toBeGreaterThan(page.getHeight()); // landscape
    expect(Math.round(page.getWidth())).toBe(842); // a4 landscape ≈ 841.89
  });

  it('forces portrait when orientation is explicit', async () => {
    const bytes = await imagesToPdf([{ bytes: TINY_JPEG, name: 'wide.jpg' }], {
      pageSize: 'letter',
      orientation: 'portrait',
      margin: 12,
    });
    const doc = await PDFDocument.load(bytes);
    const page = doc.getPage(0);
    expect(page.getHeight()).toBeGreaterThan(page.getWidth());
    expect(Math.round(page.getHeight())).toBe(792);
  });

  it('rejects unknown formats with a helpful message', async () => {
    await expect(
      imagesToPdf([{ bytes: new Uint8Array([1, 2, 3, 4]), name: 'mystery.bin' }]),
    ).rejects.toThrow(/not a PNG, JPEG, or WebP/);
  });

  it('rejects WebP in non-browser environments with a typed error', async () => {
    const webp = Uint8Array.from([
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x00, 0x00,
    ]);
    await expect(imagesToPdf([{ bytes: webp, name: 'x.webp' }])).rejects.toThrow(/browser/i);
  });

  it('rejects empty input', async () => {
    await expect(imagesToPdf([])).rejects.toThrow(/at least one image/i);
  });

  it('normalizeImages measures PNG dims unsigned (regression: signed shift)', async () => {
    const normalized = await normalizeImages([{ bytes: TINY_PNG, name: 'a.png' }]);
    expect(normalized[0]!.width).toBe(1);
    expect(normalized[0]!.height).toBe(1);
  });
});

describe('PDF → images (packaging logic with mocked render)', () => {
  it('packages selected pages into a ZIP with ordered names', async () => {
    const fakeRender = vi
      .fn()
      .mockImplementation(async (_bytes, page: number) => `data:image/png;base64,${btoa('page-' + page)}`);
    const bytes = await createSimplePdf(3);
    const result = await exportPagesAsImages(
      bytes,
      { format: 'png', pages: [3, 1] },
      fakeRender as unknown as Parameters<typeof exportPagesAsImages>[2],
    );
    expect(result.count).toBe(2);
    expect(result.names).toEqual(['page-003.png', 'page-001.png']);
    expect(fakeRender).toHaveBeenCalledTimes(2);
  });

  it('rejects out-of-range page selections', async () => {
    const bytes = await createSimplePdf(2);
    await expect(
      exportPagesAsImages(bytes, { pages: [1, 99] }, vi.fn() as unknown as Parameters<typeof exportPagesAsImages>[2]),
    ).rejects.toThrow(RangeError);
    await expect(
      exportPagesAsImages(bytes, { pages: [] }, vi.fn() as unknown as Parameters<typeof exportPagesAsImages>[2]),
    ).rejects.toThrow(/at least one page/i);
  });

  it('clamps quality and scale', () => {
    expect(clampQuality(undefined)).toBe(0.92);
    expect(clampQuality(5)).toBe(1);
    expect(clampQuality(0.01)).toBe(0.1);
    expect(clampScale(undefined)).toBe(2);
    expect(clampScale(99)).toBe(4);
    expect(clampScale(0)).toBe(1);
  });
});

describe('OCR orchestration (mocked tesseract + render)', () => {
  const makeResult = (pageNumber: number, text: string, confidence: number): OcrPageResult => ({
    pageNumber,
    text,
    confidence,
  });

  it('assembles multi-page text with separators', () => {
    const text = assembleText([
      makeResult(1, 'First page', 90),
      makeResult(2, '  Second page  ', 85),
    ]);
    expect(text).toBe('--- Page 1 ---\nFirst page\n\n--- Page 2 ---\nSecond page');
  });

  it('recognizes selected pages in order with progress callbacks', async () => {
    const bytes = await createSimplePdf(3);
    const render = vi.fn().mockImplementation(async (_bytes, page: number) => `data:image/png;base64,${btoa('page-' + page)}`);
    vi.doMock('tesseract.js', () => ({
      createWorker: vi.fn(async () => ({
        recognize: vi.fn(async (image: string) => {
          const n = Number(atob(image.slice(image.indexOf(',') + 1)).replace('page-', ''));
          return { data: { text: `Text of page ${n}`, confidence: 88 } };
        }),
        terminate: vi.fn(async () => undefined),
      })),
    }));
    const { recognizePdf: freshRecognize } = await import('../../src/lib/ocr/ocrService');
    const progress: Array<[number, number]> = [];
    const result = await freshRecognize(
      bytes,
      { pages: [2, 1], language: 'eng', onProgress: (p, page) => progress.push([p, page]) },
      render as unknown as Parameters<typeof freshRecognize>[2],
    );
    expect(result.pages.map((p) => p.pageNumber)).toEqual([2, 1]);
    expect(result.text).toContain('Text of page 2');
    expect(result.text).toContain('--- Page 1 ---');
    expect(render).toHaveBeenCalledTimes(2);
    expect(progress.length).toBe(4); // start + end per page
  });

  it('rejects out-of-range pages before spawning the worker', async () => {
    const bytes = await createSimplePdf(1);
    await expect(
      recognizePdf(bytes, { pages: [2] }, vi.fn() as unknown as Parameters<typeof recognizePdf>[2]),
    ).rejects.toThrow(RangeError);
  });

  it('rejects empty page selections', async () => {
    const bytes = await createSimplePdf(1);
    await expect(
      recognizePdf(bytes, { pages: [] }, vi.fn() as unknown as Parameters<typeof recognizePdf>[2]),
    ).rejects.toThrow(/at least one page/i);
  });
});
