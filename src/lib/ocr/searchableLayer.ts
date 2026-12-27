import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { canvasPointToPage, normalizeRect } from '../pdf/coordinates';
import { sanitizeWinAnsi } from '../pdf/pdfPageOpsService';
import { PdfParseError } from '../pdf/types';
import type { OcrPageResult } from './ocrService';

/**
 * Build the "searchable PDF" half of OCR: the original page keeps its scan,
 * and every recognized word is written into the content stream as invisible
 * text (0 opacity) at the word's real position.
 *
 * The result behaves like an OCRed PDF in any viewer: the text cannot be
 * seen, but it can be selected, searched and copied.
 *
 * Coordinate mapping is the inverse of the render used for recognition —
 * `canvasPointToPage` from the shared coordinate module, so a page rotated
 * 90/180/270 gets its words back in the right place.
 */

export interface SearchableLayerOptions {
  /** Render scale used for OCR (default 2). Must match the recognized image. */
  scale?: number;
  /** Total rotation used for OCR (default 0). */
  rotation?: number;
}

export async function addSearchableTextLayer(
  bytes: Uint8Array,
  pages: OcrPageResult[],
  options: SearchableLayerOptions = {},
): Promise<Uint8Array> {
  if (pages.length === 0) throw new PdfParseError('Nothing was recognized.');

  const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const scale = options.scale ?? 2;
  const documentPages = doc.getPages();

  for (const result of pages) {
    const page = documentPages[result.pageNumber - 1];
    if (!page) continue;
    const rotation = options.rotation ?? page.getRotation().angle;
    // pdf-lib's getSize() reports the un-rotated page box, which is the space
    // the coordinate helpers expect.
    const { width, height } = page.getSize();
    const dims = { width, height };

    for (const word of result.words ?? []) {
      const text = sanitizeWinAnsi(word.text).trim();
      if (!text) continue;

      const a = canvasPointToPage({ x: word.x0, y: word.y1 }, dims, rotation, scale);
      const b = canvasPointToPage({ x: word.x1, y: word.y0 }, dims, rotation, scale);
      const box = normalizeRect(a, b);
      if (box.width <= 0 || box.height <= 0) continue;

      // Fit the font to the recognized box: cap by height, and shrink further
      // if the word would overrun its box width.
      const byHeight = box.height * 0.85;
      const unitWidth = font.widthOfTextAtSize(text, 1);
      const byWidth = unitWidth > 0 ? box.width / unitWidth : byHeight;
      const size = Math.max(1, Math.min(byHeight, byWidth));

      page.drawText(text, {
        x: box.x,
        y: box.y + box.height * 0.1,
        size,
        font,
        color: rgb(0, 0, 0),
        // Invisible but real: selectable, searchable, copyable.
        opacity: 0,
      });
    }
  }

  return doc.save();
}

/** Words recognized per page, for reporting without leaking the text. */
export function countRecognizedWords(pages: OcrPageResult[]): number {
  return pages.reduce((total, page) => total + (page.words?.length ?? 0), 0);
}