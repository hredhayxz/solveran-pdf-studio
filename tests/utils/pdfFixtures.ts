import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

/**
 * Deterministic PDF fixtures built with pdf-lib. Every test dataset in the
 * suite derives from these so failures are reproducible byte-for-byte.
 */

export async function createSimplePdf(pageCount = 3, title = 'Fixture'): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor('Solveran Test Suite');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pageCount; i++) {
    const page = doc.addPage([595.28, 841.89]); // A4 portrait
    page.drawText(`Page ${i} of ${pageCount}`, {
      x: 50,
      y: 750,
      size: 24,
      font,
      color: rgb(0.04, 0.34, 0.82),
    });
  }
  return doc.save();
}

/** Page 1: A4 portrait (595×842), page 2: US Letter landscape (792×612). */
export async function createMixedOrientationPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const a4 = doc.addPage([595.28, 841.89]);
  a4.drawText('Portrait A4', { x: 50, y: 750, size: 24, font });
  const letter = doc.addPage([792, 612]);
  letter.drawText('Landscape Letter', { x: 50, y: 520, size: 24, font });
  return doc.save();
}

/** One page per rotation: 0°, 90°, 180°, 270°. */
export async function createRotatedPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const rotations = [0, 90, 180, 270];
  for (const angle of rotations) {
    const page = doc.addPage([595.28, 841.89]);
    page.drawText(`Rotated ${angle}`, { x: 50, y: 750, size: 24, font });
    page.setRotation(degrees(angle));
  }
  return doc.save();
}

export async function createLargePdf(pageCount = 120): Promise<Uint8Array> {
  return createSimplePdf(pageCount, 'Large Fixture');
}

/** A file that is definitely not a PDF (renamed JPEG header bytes). */
export function createFakePdfBytes(): Uint8Array {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  return jpeg;
}

/** Truncated PDF: valid header, cut mid-stream before EOF. */
export async function createTruncatedPdf(): Promise<Uint8Array> {
  const full = await createSimplePdf(2);
  return full.slice(0, Math.floor(full.length * 0.6));
}

/** 0-byte "PDF". */
export function createEmptyPdf(): Uint8Array {
  return new Uint8Array(0);
}

/** Quick page-count probe used by assertions (rejects encrypted docs). */
export async function pageCountOf(bytes: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  return doc.getPageCount();
}
