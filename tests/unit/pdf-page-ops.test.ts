import { describe, expect, it } from 'vitest';
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import type { PDFRef } from 'pdf-lib';
import JSZip from 'jszip';
import {
  addPageNumbers,
  addWatermark,
  deletePages,
  duplicatePages,
  extractPages,
  insertBlankPage,
  mergePdfs,
  reorderPages,
  rotatePages,
  sanitizeWinAnsi,
  splitByRanges,
  splitEveryN,
  splitOddEven,
  zipFiles,
} from '../../src/lib/pdf/pdfPageOpsService';
import { encrypt } from '../../src/lib/pdf/pdfSecurityService';
import { PdfPasswordError, PdfParseError } from '../../src/lib/pdf/types';
import {
  createFakePdfBytes,
  createMixedOrientationPdf,
  createRotatedPdf,
  createSimplePdf,
  createTruncatedPdf,
  pageCountOf,
} from '../utils/pdfFixtures';

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

interface PageFact {
  width: number;
  height: number;
  rotation: number;
}

/** Reload with pdf-lib and read each page's size + rotation (ground truth). */
async function pageFacts(bytes: Uint8Array): Promise<PageFact[]> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  return doc.getPages().map((page) => {
    const { width, height } = page.getSize();
    return { width, height, rotation: page.getRotation().angle };
  });
}

/**
 * pdf-lib writes text with hex strings ("<50616765…> Tj"); turn them back
 * into latin-1 so assertions can look for the drawn text.
 */
function decodeHexText(raw: string): string {
  return raw.replace(/<([0-9A-Fa-f]+)>\s*Tj/g, (_match, hex: string) => {
    const pairs = hex.match(/.{2}/g) ?? [];
    const bytes = pairs.map((pair) => Number.parseInt(pair, 16));
    return `${Buffer.from(bytes).toString('latin1')} Tj`;
  });
}

/**
 * Inflate a page's content stream(s) into latin-1 text so drawn text and
 * text matrices can be asserted directly.
 */
async function streamText(bytes: Uint8Array, pageIndex: number): Promise<string> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  const contents = doc.getPage(pageIndex).node.Contents();
  if (!contents) return '';
  const chunks: Buffer[] = [];
  const collect = (entry: unknown) => {
    const stream = entry instanceof PDFRawStream ? entry : doc.context.lookup(entry as PDFRef);
    if (stream instanceof PDFRawStream) {
      chunks.push(Buffer.from(decodePDFRawStream(stream).decode()));
    }
  };
  if (contents instanceof PDFArray) {
    for (let index = 0; index < contents.size(); index += 1) collect(contents.get(index));
  } else {
    collect(contents);
  }
  return decodeHexText(Buffer.concat(chunks).toString('latin1'));
}

/**
 * The Tm matrix pdf-lib writes for the watermark's rotated text — identified
 * by its ~0.7071 (cos 45°) diagonal. Returns [a, b, c, d].
 */
function diagonalTextMatrix(stream: string): [number, number, number, number] | undefined {
  const pattern = /(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) Tm/g;
  for (const match of stream.matchAll(pattern)) {
    const [a, b, c, d] = match.slice(1).map(Number) as [number, number, number, number];
    if (Math.abs(a - 0.7071068) < 1e-4 && Math.abs(d - 0.7071068) < 1e-4) return [a, b, c, d];
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Merge                                                               */
/* ------------------------------------------------------------------ */

describe('mergePdfs', () => {
  it('merges a 2-page and a 3-page fixture into 5 pages', async () => {
    const result = await mergePdfs([
      { bytes: await createSimplePdf(2, 'First') },
      { bytes: await createSimplePdf(3, 'Second') },
    ]);
    expect(result.pageCount).toBe(5);
    expect(await pageCountOf(result.bytes)).toBe(5);
  });

  it('keeps document order and per-page sizes', async () => {
    const merged = await mergePdfs([
      { bytes: await createMixedOrientationPdf() },
      { bytes: await createSimplePdf(2) },
    ]);
    const facts = await pageFacts(merged.bytes);
    expect(facts.map((fact) => [fact.width, fact.height])).toEqual([
      [595.28, 841.89], // mixed fixture page 1 (A4 portrait)
      [792, 612], // mixed fixture page 2 (letter landscape)
      [595.28, 841.89],
      [595.28, 841.89],
    ]);
  });

  it('merges an encrypted input when its password is provided', async () => {
    const encrypted = await encrypt(await createSimplePdf(2, 'Secret'), {
      userPassword: 'pw',
      ownerPassword: 'pw',
    });
    const result = await mergePdfs([
      { bytes: await createSimplePdf(3) },
      { bytes: encrypted, password: 'pw' },
    ], );
    expect(result.pageCount).toBe(5);
    expect(await pageCountOf(result.bytes)).toBe(5);
  }, 30000);

  it('rejects an encrypted input that has no password', async () => {
    const encrypted = await encrypt(await createSimplePdf(2, 'Secret'), {
      userPassword: 'pw',
      ownerPassword: 'pw',
    });
    await expect(mergePdfs([{ bytes: encrypted }])).rejects.toThrow(
      'This PDF is password-protected — enter its password to merge it',
    );
    await expect(mergePdfs([{ bytes: encrypted }])).rejects.toBeInstanceOf(PdfPasswordError);
  }, 30000);

  it('rejects a wrong password as PdfPasswordError', async () => {
    const encrypted = await encrypt(await createSimplePdf(1, 'Secret'), {
      userPassword: 'pw',
      ownerPassword: 'pw',
    });
    await expect(
      mergePdfs([{ bytes: encrypted, password: 'not-the-password' }]),
    ).rejects.toBeInstanceOf(PdfPasswordError);
  }, 30000);

  it('rejects an empty input list', async () => {
    await expect(mergePdfs([])).rejects.toThrow('Add at least one PDF to merge');
  });
});

/* ------------------------------------------------------------------ */
/* Extract                                                             */
/* ------------------------------------------------------------------ */

describe('extractPages', () => {
  it('preserves duplicates and the requested order', async () => {
    const extracted = await extractPages(await createSimplePdf(3), [3, 1, 3]);
    expect(await pageCountOf(extracted)).toBe(3);
  });

  it('keeps order across differently sized pages', async () => {
    const extracted = await extractPages(await createMixedOrientationPdf(), [2, 1, 2]);
    const facts = await pageFacts(extracted);
    expect(facts.map((fact) => [fact.width, fact.height])).toEqual([
      [792, 612],
      [595.28, 841.89],
      [792, 612],
    ]);
  });

  it('rejects out-of-range, zero, and empty selections', async () => {
    const bytes = await createSimplePdf(3);
    await expect(extractPages(bytes, [9])).rejects.toBeInstanceOf(PdfParseError);
    await expect(extractPages(bytes, [0])).rejects.toBeInstanceOf(PdfParseError);
    await expect(extractPages(bytes, [])).rejects.toBeInstanceOf(PdfParseError);

    const error = await extractPages(bytes, []).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(PdfParseError);
    expect((error as PdfParseError).code).toBe('PDF_PARSE_ERROR');
  });

  it('maps corrupt and encrypted inputs to typed errors', async () => {
    await expect(extractPages(createFakePdfBytes(), [1])).rejects.toBeInstanceOf(PdfParseError);
    await expect(extractPages(await createTruncatedPdf(), [1])).rejects.toBeInstanceOf(
      PdfParseError,
    );
    const encrypted = await encrypt(await createSimplePdf(1), {
      userPassword: 'pw',
      ownerPassword: 'pw',
    });
    await expect(extractPages(encrypted, [1])).rejects.toBeInstanceOf(PdfPasswordError);
  }, 30000);
});

/* ------------------------------------------------------------------ */
/* Split                                                               */
/* ------------------------------------------------------------------ */

describe('splitByRanges', () => {
  it('writes one correctly named file per group', async () => {
    const result = await splitByRanges(await createSimplePdf(3), [[1, 2], [3]], 'fixture');
    expect(result.files.map((file) => file.name)).toEqual(['fixture-p1-2.pdf', 'fixture-p3.pdf']);
    expect(result.files.map((file) => file.pages)).toEqual([[1, 2], [3]]);
    expect(await pageCountOf(result.files[0]!.bytes)).toBe(2);
    expect(await pageCountOf(result.files[1]!.bytes)).toBe(1);
  });

  it('rejects empty groups', async () => {
    await expect(splitByRanges(await createSimplePdf(2), [], 'fixture')).rejects.toBeInstanceOf(
      PdfParseError,
    );
    await expect(
      splitByRanges(await createSimplePdf(2), [[1], []], 'fixture'),
    ).rejects.toBeInstanceOf(PdfParseError);
  });
});

describe('splitEveryN', () => {
  it('chunks 5 pages into 2+2+1 files', async () => {
    const result = await splitEveryN(await createSimplePdf(5), 2, 'fixture');
    expect(result.files.map((file) => file.name)).toEqual([
      'fixture-p1-2.pdf',
      'fixture-p3-4.pdf',
      'fixture-p5.pdf',
    ]);
    expect(await pageCountOf(result.files[0]!.bytes)).toBe(2);
    expect(await pageCountOf(result.files[1]!.bytes)).toBe(2);
    expect(await pageCountOf(result.files[2]!.bytes)).toBe(1);
  });
});

describe('splitOddEven', () => {
  it('writes odd and even files for a 4-page document', async () => {
    const result = await splitOddEven(await createSimplePdf(4), 'fixture');
    expect(result.files.map((file) => file.name)).toEqual(['fixture-odd.pdf', 'fixture-even.pdf']);
    expect(result.files.map((file) => file.pages)).toEqual([[1, 3], [2, 4]]);
    expect(await pageCountOf(result.files[0]!.bytes)).toBe(2);
    expect(await pageCountOf(result.files[1]!.bytes)).toBe(2);
  });

  it('skips the even file when the document has a single page', async () => {
    const result = await splitOddEven(await createSimplePdf(1), 'one');
    expect(result.files).toHaveLength(1);
    expect(result.files[0]!.name).toBe('one-odd.pdf');
  });
});

/* ------------------------------------------------------------------ */
/* Delete / rotate / duplicate / insert / reorder                      */
/* ------------------------------------------------------------------ */

describe('deletePages', () => {
  it('deletes a partial selection and keeps the rest', async () => {
    const deleted = await deletePages(await createSimplePdf(4), [2, 4]);
    expect(await pageCountOf(deleted)).toBe(2);
    const deletedFirstAndLast = await deletePages(await createSimplePdf(3), [1, 3]);
    expect(await pageCountOf(deletedFirstAndLast)).toBe(1);
  });

  it('refuses to delete every page', async () => {
    await expect(deletePages(await createSimplePdf(3), [1, 2, 3])).rejects.toThrow(
      'Cannot delete every page',
    );
  });

  it('rejects out-of-range selections', async () => {
    await expect(deletePages(await createSimplePdf(3), [5])).rejects.toBeInstanceOf(PdfParseError);
  });
});

describe('rotatePages', () => {
  it('adds 90° to every existing rotation, normalized mod 360', async () => {
    const rotated = await rotatePages(await createRotatedPdf(), [1, 2, 3, 4], 90);
    expect((await pageFacts(rotated)).map((fact) => fact.rotation)).toEqual([90, 180, 270, 0]);
  });

  it('rotates only the requested pages', async () => {
    const rotated = await rotatePages(await createRotatedPdf(), [2], 90);
    expect((await pageFacts(rotated)).map((fact) => fact.rotation)).toEqual([0, 180, 180, 270]);
  });

  it('rejects deltas other than 90, 180, 270', async () => {
    const bytes = await createSimplePdf(2);
    const invalidDelta = 45 as unknown as 90;
    await expect(rotatePages(bytes, [1], invalidDelta)).rejects.toBeInstanceOf(PdfParseError);
    const invalidDelta360 = 360 as unknown as 90;
    await expect(rotatePages(bytes, [1], invalidDelta360)).rejects.toBeInstanceOf(PdfParseError);
  });
});

describe('duplicatePages', () => {
  it('appends copies at the end in the given order', async () => {
    const duplicated = await duplicatePages(await createMixedOrientationPdf(), [2, 1]);
    expect(await pageCountOf(duplicated)).toBe(4);
    const facts = await pageFacts(duplicated);
    expect(facts[2]).toMatchObject({ width: 792, height: 612 }); // copy of page 2 first
    expect(facts[3]).toMatchObject({ width: 595.28, height: 841.89 }); // then copy of page 1
  });

  it('rejects out-of-range pages', async () => {
    await expect(duplicatePages(await createSimplePdf(2), [3])).rejects.toBeInstanceOf(
      PdfParseError,
    );
  });
});

describe('insertBlankPage', () => {
  it('appends a blank after the last page by default, inheriting its size', async () => {
    const withBlank = await insertBlankPage(await createMixedOrientationPdf());
    const facts = await pageFacts(withBlank);
    expect(facts).toHaveLength(3);
    expect(facts[2]).toEqual({ width: 792, height: 612, rotation: 0 });
  });

  it('inserts a blank mid-document at the right position with the right size', async () => {
    const mixed = await createMixedOrientationPdf();
    const custom = await insertBlankPage(mixed, 1, { width: 200, height: 300 });
    const customFacts = await pageFacts(custom);
    expect(customFacts).toHaveLength(3);
    expect(customFacts[1]).toEqual({ width: 200, height: 300, rotation: 0 });
    expect(customFacts[2]).toMatchObject({ width: 792, height: 612 }); // shifted, not replaced

    const inheriting = await insertBlankPage(mixed, 1);
    expect((await pageFacts(inheriting))[1]).toMatchObject({ width: 595.28, height: 841.89 });

    await expect(insertBlankPage(mixed, 3)).rejects.toBeInstanceOf(PdfParseError);
  });
});

describe('reorderPages', () => {
  it('reorders pages for a full permutation', async () => {
    const reordered = await reorderPages(await createMixedOrientationPdf(), [2, 1]);
    const facts = await pageFacts(reordered);
    expect(facts).toHaveLength(2);
    expect(facts[0]).toMatchObject({ width: 792, height: 612 });
    expect(facts[1]).toMatchObject({ width: 595.28, height: 841.89 });
  });

  it('rejects orders that are not a permutation of every page', async () => {
    const bytes = await createSimplePdf(3);
    const expected = 'Page order must include every page exactly once';
    await expect(reorderPages(bytes, [1])).rejects.toThrow(expected);
    await expect(reorderPages(bytes, [1, 2, 1])).rejects.toThrow(expected);
    await expect(reorderPages(bytes, [2, 3])).rejects.toThrow(expected);
    await expect(reorderPages(bytes, [1, 2, 4])).rejects.toThrow(expected);
  });
});

/* ------------------------------------------------------------------ */
/* Watermark                                                           */
/* ------------------------------------------------------------------ */

describe('addWatermark', () => {
  it('stamps every page by default and reloads cleanly', async () => {
    const marked = await addWatermark(await createSimplePdf(3), { text: 'CONFIDENTIAL' });
    expect(await pageCountOf(marked)).toBe(3);
    for (const pageIndex of [0, 1, 2]) {
      expect(await streamText(marked, pageIndex)).toContain('CONFIDENTIAL');
    }
  });

  it('sanitizes non-WinAnsi text instead of throwing', async () => {
    const marked = await addWatermark(await createSimplePdf(2), { text: 'Héllo ✓ 私' });
    expect(await pageCountOf(marked)).toBe(2);
    expect(await streamText(marked, 0)).toContain('Héllo ? ?');
  });

  it('with allPages=false marks only the first page', async () => {
    const marked = await addWatermark(await createSimplePdf(3), {
      text: 'DRAFT',
      allPages: false,
    });
    expect(await streamText(marked, 0)).toContain('DRAFT');
    expect(await streamText(marked, 1)).not.toContain('DRAFT');
    expect(await streamText(marked, 2)).not.toContain('DRAFT');
  });

  it('compensates for page rotation so the watermark still looks diagonal', async () => {
    const marked = await addWatermark(await createRotatedPdf(), { text: 'WM' });
    // Page 1 has no rotation: b = sin(45°) is positive.
    const upright = diagonalTextMatrix(await streamText(marked, 0));
    expect(upright).toBeDefined();
    expect(upright![1]).toBeCloseTo(0.7071, 2); // b > 0
    expect(upright![2]).toBeCloseTo(-0.7071, 2); // c < 0
    // Page 2 is rotated 90°: drawn at 45° - 90° = -45°, so b flips sign.
    const turned = diagonalTextMatrix(await streamText(marked, 1));
    expect(turned).toBeDefined();
    expect(turned![1]).toBeCloseTo(-0.7071, 2); // b < 0
    expect(turned![2]).toBeCloseTo(0.7071, 2); // c > 0
  });
});

/* ------------------------------------------------------------------ */
/* Page numbers                                                        */
/* ------------------------------------------------------------------ */

describe('addPageNumbers', () => {
  it('renders the default template on every page without error', async () => {
    const numbered = await addPageNumbers(await createSimplePdf(3), { position: 'bottom-center' });
    expect(await pageCountOf(numbered)).toBe(3);
    expect(await streamText(numbered, 0)).toContain('Page 1 of 3');
    expect(await streamText(numbered, 1)).toContain('Page 2 of 3');
    expect(await streamText(numbered, 2)).toContain('Page 3 of 3');
  });

  it('supports a custom template, startAt, and every position', async () => {
    const bytes = await createSimplePdf(3);
    const custom = await addPageNumbers(bytes, {
      position: 'top-right',
      template: '{n}/{total}',
      startAt: 5,
      fontSize: 9,
    });
    expect(await streamText(custom, 0)).toContain('5/3');
    expect(await streamText(custom, 2)).toContain('7/3');

    const positions = [
      'bottom-center',
      'bottom-right',
      'bottom-left',
      'top-center',
      'top-right',
    ] as const;
    for (const position of positions) {
      const numbered = await addPageNumbers(await createMixedOrientationPdf(), { position });
      expect(await pageCountOf(numbered)).toBe(2);
      expect(await streamText(numbered, 0)).toContain('Page 1 of 2');
    }
  });
});

/* ------------------------------------------------------------------ */
/* Zip packaging                                                       */
/* ------------------------------------------------------------------ */

describe('zipFiles', () => {
  it('roundtrips files with matching names and bytes', async () => {
    const first = await createSimplePdf(2, 'First');
    const second = await createMixedOrientationPdf();
    const archive = await zipFiles([
      { name: 'first.pdf', bytes: first },
      { name: 'second.pdf', bytes: second },
    ]);
    const zip = await JSZip.loadAsync(archive);
    expect(Object.keys(zip.files).sort()).toEqual(['first.pdf', 'second.pdf']);
    expect(await zip.files['first.pdf']!.async('uint8array')).toEqual(first);
    expect(await zip.files['second.pdf']!.async('uint8array')).toEqual(second);
  });

  it('rejects duplicate file names', async () => {
    const bytes = await createSimplePdf(1);
    await expect(
      zipFiles([
        { name: 'fixture.pdf', bytes },
        { name: 'fixture.pdf', bytes },
      ]),
    ).rejects.toThrow('Duplicate file name in archive: fixture.pdf');
  });
});

/* ------------------------------------------------------------------ */
/* Sanitizer                                                           */
/* ------------------------------------------------------------------ */

describe('sanitizeWinAnsi', () => {
  it('keeps Latin-1 characters and ASCII untouched', () => {
    expect(sanitizeWinAnsi('Plain 123!')).toBe('Plain 123!');
    expect(sanitizeWinAnsi('Héllo')).toBe('Héllo');
  });

  it('replaces non-Latin-1 characters with "?"', () => {
    expect(sanitizeWinAnsi('Héllo ✓ 私')).toBe('Héllo ? ?');
    expect(sanitizeWinAnsi('😀')).toBe('?');
    expect(sanitizeWinAnsi('')).toBe('');
  });
});
