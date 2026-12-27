// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { addSearchableTextLayer, countRecognizedWords } from '../../src/lib/ocr/searchableLayer';
import { extractAllText } from '../../src/lib/pdf/pdfDocumentService';
import { createSimplePdf } from '../utils/pdfFixtures';
import type { OcrPageResult } from '../../src/lib/ocr/ocrService';

/**
 * The searchable-PDF half of OCR: recognized words become invisible text at
 * their real position, so a scan can be selected and searched without looking
 * any different. tesseract is not involved here — the layer builder is tested
 * against hand-built word boxes, which is exactly what the recognizer feeds it.
 */

function word(text: string, x0: number, y0: number, x1: number, y1: number) {
  return { text, x0, y0, x1, y1, confidence: 90 };
}

describe('addSearchableTextLayer', () => {
  it('writes recognized words into the page as extractable text', async () => {
    const pdf = await createSimplePdf(1);
    const pages: OcrPageResult[] = [
      {
        pageNumber: 1,
        text: 'Invoice total',
        confidence: 92,
        words: [word('Invoice', 120, 100, 260, 140), word('total', 280, 100, 360, 140)],
      },
    ];

    const out = await addSearchableTextLayer(pdf, pages, { scale: 2, rotation: 0 });
    const texts = await extractAllText(out);
    expect(texts[0]).toContain('Invoice');
    expect(texts[0]).toContain('total');
  });

  it('keeps the page count and the original page content intact', async () => {
    const pdf = await createSimplePdf(3);
    const pages: OcrPageResult[] = [
      { pageNumber: 2, text: 'Middle page', confidence: 80, words: [word('Middle', 100, 100, 220, 140)] },
    ];
    const out = await addSearchableTextLayer(pdf, pages, { scale: 2, rotation: 0 });
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(3);
    const texts = await extractAllText(out);
    // The original fixture text survives on page 1 and page 3.
    expect(texts[0]).toContain('Page 1 of 3');
    expect(texts[2]).toContain('Page 3 of 3');
  });

  it('maps word boxes through a 90° rotation without crashing', async () => {
    const pdf = await createSimplePdf(1);
    const pages: OcrPageResult[] = [
      {
        pageNumber: 1,
        text: 'Rotated scan',
        confidence: 75,
        words: [word('Rotated', 120, 100, 260, 140)],
      },
    ];
    const out = await addSearchableTextLayer(pdf, pages, { scale: 2, rotation: 90 });
    const texts = await extractAllText(out);
    expect(texts[0]).toContain('Rotated');
  });

  it('uses each page intrinsic /Rotate automatically when options.rotation is omitted', async () => {
    const { degrees } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    const page = doc.addPage([595, 842]);
    page.setRotation(degrees(90));
    const rotatedPdf = await doc.save();

    const out = await addSearchableTextLayer(rotatedPdf, [
      {
        pageNumber: 1,
        text: 'IntrinsicRotated',
        confidence: 95,
        words: [word('IntrinsicRotated', 200, 120, 420, 160)],
      },
    ]);
    const texts = await extractAllText(out);
    expect(texts[0]).toContain('IntrinsicRotated');
  });

  it('ignores empty words and empty results', async () => {
    const pdf = await createSimplePdf(1);
    const out = await addSearchableTextLayer(
      pdf,
      [{ pageNumber: 1, text: '', confidence: 0, words: [word('   ', 10, 10, 20, 20)] }],
      { scale: 2 },
    );
    await expect(extractAllText(out)).resolves.toHaveLength(1);
  });

  it('rejects an empty page list', async () => {
    const pdf = await createSimplePdf(1);
    await expect(addSearchableTextLayer(pdf, [])).rejects.toThrow(/nothing was recognized/i);
  });

  it('counts recognized words across pages', () => {
    expect(
      countRecognizedWords([
        { pageNumber: 1, text: '', confidence: 0, words: [word('a', 0, 0, 1, 1)] },
        { pageNumber: 2, text: '', confidence: 0 },
        {
          pageNumber: 3,
          text: '',
          confidence: 0,
          words: [word('b', 0, 0, 1, 1), word('c', 0, 0, 1, 1)],
        },
      ]),
    ).toBe(3);
  });
});