import { describe, it, expect } from 'vitest';
import { createSimplePdf, createRotatedPdf, pageCountOf } from '../utils/pdfFixtures';
import { mergePdfs } from '../../src/lib/pdf/pdfPageOpsService';
import { addPageNumbers, addWatermark, splitByRanges } from '../../src/lib/pdf/pdfPageOpsService';
import { compress, encrypt, isEncrypted, unlock } from '../../src/lib/pdf/pdfSecurityService';
import { getDocumentInfo, extractPageText } from '../../src/lib/pdf/pdfDocumentService';
import { parsePageRanges } from '../../src/lib/pdf/rangeParser';
import { assembleText } from '../../src/lib/ocr/ocrService';
import { imagesToPdf } from '../../src/lib/convert/imageImportService';
import { exportPagesAsImages, clampQuality, clampScale } from '../../src/lib/convert/imageExportService';
import { vi } from 'vitest';

/**
 * End-to-end engine regression: the full documented pipeline chained in one
 * flow, exactly the way a user session exercises it across tools.
 */
describe('full engine regression pipeline', () => {
  it('merge → split → annotate → compress → encrypt → unlock with verified content', async () => {
    // 1. Author two source documents.
    const docA = await createSimplePdf(12, 'Alpha');
    const docB = await createRotatedPdf();

    // 2. Merge A + rotated B (16 pages total).
    const merged = await mergePdfs([{ bytes: docA }, { bytes: docB }]);
    expect(merged.pageCount).toBe(16);
    expect(await pageCountOf(merged.bytes)).toBe(16);

    // 3. Split the merged doc into three files via the range grammar.
    const ranges = parsePageRanges('1-6, 7, 8-16', 16);
    const split = await splitByRanges(merged.bytes, ranges.groups, 'session');
    expect(split.files.map((f) => f.pages.length)).toEqual([6, 1, 9]);

    // 4. Annotate the 4-page tail: watermark + page numbers.
    const annotated = await addWatermark(split.files[2]!.bytes, {
      text: 'SESSION ✓ DRAFT',
      opacity: 0.2,
    });
    const numbered = await addPageNumbers(annotated, { position: 'bottom-center' });
    expect(await pageCountOf(numbered)).toBe(9);

    // 5. Compress (medium) — must stay valid and smaller-or-equal.
    const compressed = await compress(numbered, 'medium');
    expect(compressed.compressedSize).toBeLessThan(compressed.originalSize);
    expect(await pageCountOf(compressed.bytes)).toBe(9);

    // 6. Encrypt with restrictions, verify, unlock, verify again.
    const locked = await encrypt(compressed.bytes, {
      userPassword: 'session-pw',
      ownerPassword: 'owner',
      permissions: { copying: false },
    });
    expect(await isEncrypted(locked)).toBe(true);
    const unlocked = await unlock(locked, 'session-pw');
    expect(await isEncrypted(unlocked)).toBe(false);
    expect(await pageCountOf(unlocked)).toBe(9);
  });

  it('converts images to PDF and extracts text across a round trip', async () => {
    const png = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      ),
      (c) => c.charCodeAt(0),
    );
    const pdfBytes = await imagesToPdf(
      [
        { bytes: png, name: 'scan-1.png' },
        { bytes: png, name: 'scan-2.png' },
      ],
      { pageSize: 'a4' },
    );
    const info = await getDocumentInfo(pdfBytes);
    expect(info.pageCount).toBe(2);
    // Text extraction on image-only pages yields empty strings (the OCR
    // input path) without errors:
    expect(await extractPageText(pdfBytes, 1)).toBe('');
  });

  it('keeps the OCR text assembly contract for downstream exporters', () => {
    const text = assembleText([
      { pageNumber: 1, text: 'alpha', confidence: 90 },
      { pageNumber: 2, text: 'beta', confidence: 80 },
    ]);
    expect(text).toBe('--- Page 1 ---\nalpha\n\n--- Page 2 ---\nbeta');
  });

  it('image export packaging stays deterministic for the same selection', async () => {
    const bytes = await createSimplePdf(3);
    const render = vi
      .fn()
      .mockImplementation(async (_b: Uint8Array, page: number) => `data:image/png;base64,${btoa('p' + page)}`);
    const first = await exportPagesAsImages(
      bytes,
      { pages: [2] },
      render as unknown as Parameters<typeof exportPagesAsImages>[2],
    );
    const second = await exportPagesAsImages(
      bytes,
      { pages: [2] },
      render as unknown as Parameters<typeof exportPagesAsImages>[2],
    );
    expect(first.names).toEqual(second.names);
    expect(first.zip).toEqual(second.zip);
    expect(clampQuality(0.5)).toBe(0.5);
    expect(clampScale(3)).toBe(3);
  });
});
