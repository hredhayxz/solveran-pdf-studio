// @vitest-environment node
/**
 * Document service suites deliberately run in the node environment:
 *
 * 1. pdf.js selects its runtime at load — in a Node-like process it uses the
 *    fake worker and Node-safe data paths; under jsdom it would take DOM
 *    paths that need real canvas/font backends this suite does not provide.
 * 2. The service loads pdf.js's legacy build when `isRunningInNode()` is true
 *    (the standard build needs `Promise.try`, Node >= 24), and that selection
 *    is only exercised under the node environment.
 *
 * Rendering to a real canvas is intentionally NOT covered here — CI has no
 * native canvas, so `renderPageToCanvas` is exercised only through the
 * environment-independent `computeRenderedSize` viewport math.
 */
import { describe, expect, it } from 'vitest';
import {
  computeRenderedSize,
  extractAllText,
  extractPageText,
  getDocumentInfo,
  isRunningInNode,
} from '../../src/lib/pdf/pdfDocumentService';
import { encrypt } from '../../src/lib/pdf/pdfSecurityService';
import { PdfParseError, PdfPasswordError } from '../../src/lib/pdf/types';
import {
  createEmptyPdf,
  createFakePdfBytes,
  createMixedOrientationPdf,
  createRotatedPdf,
  createSimplePdf,
  createTruncatedPdf,
} from '../utils/pdfFixtures';

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
/** qpdf WASM boot + AES-256 encrypt + pdf.js load: keep well clear of the default 5 s. */
const SUITE_TIMEOUT = { timeout: 30_000 };

describe('isRunningInNode', () => {
  it('is true inside the node test environment', () => {
    expect(isRunningInNode()).toBe(true);
  });
});

describe('getDocumentInfo', () => {
  it('reports the page count of a 3-page document', SUITE_TIMEOUT, async () => {
    const bytes = await createSimplePdf(3);
    const info = await getDocumentInfo(bytes);
    expect(info.pageCount).toBe(3);
  });

  it('reports A4 page sizes for every page of the simple fixture', SUITE_TIMEOUT, async () => {
    const bytes = await createSimplePdf(3);
    const info = await getDocumentInfo(bytes);
    expect(info.pageSizes).toHaveLength(3);
    for (const size of info.pageSizes) {
      expect(size.width).toBeCloseTo(A4_WIDTH, 2);
      expect(size.height).toBeCloseTo(A4_HEIGHT, 2);
      expect(size.rotation).toBe(0);
    }
  });

  it('reads title and author from the metadata', SUITE_TIMEOUT, async () => {
    const bytes = await createSimplePdf(3, 'Fixture');
    const info = await getDocumentInfo(bytes);
    expect(info.title).toBe('Fixture');
    expect(info.author).toBe('Solveran Test Suite');
  });

  it('reports the PDF version identifier', SUITE_TIMEOUT, async () => {
    const bytes = await createSimplePdf(3);
    const info = await getDocumentInfo(bytes);
    expect(info.version).toBe('1.7');
  });

  it('keeps per-page geometry for mixed orientations', SUITE_TIMEOUT, async () => {
    const bytes = await createMixedOrientationPdf();
    const info = await getDocumentInfo(bytes);
    expect(info.pageCount).toBe(2);
    expect(info.pageSizes[0]?.width).toBeCloseTo(A4_WIDTH, 2);
    expect(info.pageSizes[0]?.height).toBeCloseTo(A4_HEIGHT, 2);
    // Page 2 is US Letter landscape authored as [792, 612].
    expect(info.pageSizes[1]?.width).toBeCloseTo(792, 2);
    expect(info.pageSizes[1]?.height).toBeCloseTo(612, 2);
  });

  it('reports rotated pages with viewer rotation and swapped viewport dims', SUITE_TIMEOUT, async () => {
    // Verified pdf.js v6 semantics: getViewport({ scale: 1 }) rotates the
    // page box, so 90°/270° pages swap width/height; page.rotate carries
    // the page's own /Rotate value.
    const bytes = await createRotatedPdf();
    const info = await getDocumentInfo(bytes);
    expect(info.pageSizes).toEqual([
      expect.objectContaining({ width: A4_WIDTH, height: A4_HEIGHT, rotation: 0 }),
      expect.objectContaining({ width: A4_HEIGHT, height: A4_WIDTH, rotation: 90 }),
      expect.objectContaining({ width: A4_WIDTH, height: A4_HEIGHT, rotation: 180 }),
      expect.objectContaining({ width: A4_HEIGHT, height: A4_WIDTH, rotation: 270 }),
    ]);
  });

  it('never consumes the caller’s buffer', SUITE_TIMEOUT, async () => {
    const bytes = await createSimplePdf(3);
    const snapshot = Array.from(bytes);
    await getDocumentInfo(bytes);
    await extractPageText(bytes, 1);
    expect(Array.from(bytes)).toEqual(snapshot);
  });
});

describe('text extraction', () => {
  it('extracts the text of a single page', SUITE_TIMEOUT, async () => {
    const bytes = await createSimplePdf(3);
    expect(await extractPageText(bytes, 2)).toContain('Page 2 of 3');
  });

  it('extracts one entry per page for the whole document', SUITE_TIMEOUT, async () => {
    const bytes = await createSimplePdf(3);
    const pages = await extractAllText(bytes);
    expect(pages).toHaveLength(3);
    expect(pages[0]).toContain('Page 1 of 3');
    expect(pages[2]).toContain('Page 3 of 3');
  });

  it.each([0, 4, 99])('rejects out-of-range page %i with a page-aware PdfParseError',
    async (pageNumber) => {
      const bytes = await createSimplePdf(3);
      const rejection = extractPageText(bytes, pageNumber);
      await expect(rejection).rejects.toBeInstanceOf(PdfParseError);
      await expect(rejection).rejects.toThrow(/page/i);
    }, SUITE_TIMEOUT.timeout);
});

describe('invalid input', () => {
  it('rejects empty bytes with "The file is empty"', SUITE_TIMEOUT, async () => {
    await expect(getDocumentInfo(createEmptyPdf())).rejects.toThrow('The file is empty');
    await expect(getDocumentInfo(createEmptyPdf())).rejects.toBeInstanceOf(PdfParseError);
  });

  it('rejects non-PDF bytes (renamed JPEG header)', SUITE_TIMEOUT, async () => {
    await expect(getDocumentInfo(createFakePdfBytes())).rejects.toBeInstanceOf(PdfParseError);
  });

  it('rejects a truncated PDF (valid header, cut before EOF)', SUITE_TIMEOUT, async () => {
    const bytes = await createTruncatedPdf();
    await expect(getDocumentInfo(bytes)).rejects.toBeInstanceOf(PdfParseError);
    await expect(extractAllText(bytes)).rejects.toBeInstanceOf(PdfParseError);
  });
});

describe('password-protected documents', () => {
  it('asks for a password when none is given', SUITE_TIMEOUT, async () => {
    const bytes = await encrypt(await createSimplePdf(3), {
      userPassword: 'solveran-user',
      ownerPassword: 'solveran-owner',
    });
    await expect(getDocumentInfo(bytes)).rejects.toBeInstanceOf(PdfPasswordError);
    await expect(getDocumentInfo(bytes)).rejects.toThrow('Password required to open this PDF');
  });

  it('reports a wrong password distinctly', SUITE_TIMEOUT, async () => {
    const bytes = await encrypt(await createSimplePdf(3), {
      userPassword: 'solveran-user',
      ownerPassword: 'solveran-owner',
    });
    const rejection = getDocumentInfo(bytes, 'definitely-not-it');
    await expect(rejection).rejects.toBeInstanceOf(PdfPasswordError);
    await expect(rejection).rejects.toThrow('Incorrect password — please try again');
  });

  it('opens and extracts normally with the correct password', SUITE_TIMEOUT, async () => {
    const bytes = await encrypt(await createSimplePdf(3), {
      userPassword: 'solveran-user',
      ownerPassword: 'solveran-owner',
    });
    const info = await getDocumentInfo(bytes, 'solveran-user');
    expect(info.pageCount).toBe(3);
    expect(info.title).toBe('Fixture');
    const pages = await extractAllText(bytes, 'solveran-user');
    expect(pages).toHaveLength(3);
    expect(pages[1]).toContain('Page 2 of 3');
  });
});

describe('computeRenderedSize', () => {
  it('measures A4 at scale 1', SUITE_TIMEOUT, async () => {
    const bytes = await createSimplePdf(3);
    const size = await computeRenderedSize(bytes, 1, 1);
    expect(size.width).toBeCloseTo(A4_WIDTH, 2);
    expect(size.height).toBeCloseTo(A4_HEIGHT, 2);
  });

  it('doubles the dimensions at scale 2', SUITE_TIMEOUT, async () => {
    const bytes = await createSimplePdf(3);
    const size = await computeRenderedSize(bytes, 1, 2);
    expect(size.width).toBeCloseTo(A4_WIDTH * 2, 2);
    expect(size.height).toBeCloseTo(A4_HEIGHT * 2, 2);
  });

  it('reports rotated geometry for rotated pages', SUITE_TIMEOUT, async () => {
    const bytes = await createRotatedPdf();
    const size = await computeRenderedSize(bytes, 2, 1);
    expect(size.width).toBeCloseTo(A4_HEIGHT, 2);
    expect(size.height).toBeCloseTo(A4_WIDTH, 2);
  });

  it.each([0, 0.05, 11, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects scale %p with a RangeError',
    async (scale) => {
      const bytes = await createSimplePdf(3);
      await expect(computeRenderedSize(bytes, 1, scale)).rejects.toBeInstanceOf(RangeError);
    },
  );

  it('accepts the scale boundaries 0.1 and 8', SUITE_TIMEOUT, async () => {
    const bytes = await createSimplePdf(1);
    await expect(computeRenderedSize(bytes, 1, 0.1)).resolves.toBeTruthy();
    await expect(computeRenderedSize(bytes, 1, 8)).resolves.toBeTruthy();
  });
});
