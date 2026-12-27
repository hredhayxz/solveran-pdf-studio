// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName } from 'pdf-lib';
import {
  baseName,
  formatBytes,
  runCompress,
  runExtract,
  runImagesToPdf,
  runMerge,
  runPageNumbers,
  runProtect,
  runSplit,
  runUnlock,
  runWatermark,
} from '../../src/features/tools/actions';
import { encrypt, isEncrypted } from '../../src/lib/pdf/pdfSecurityService';
import { extractAllText } from '../../src/lib/pdf/pdfDocumentService';
import {
  createEmptyPdf,
  createFakePdfBytes,
  createSimplePdf,
  pageCountOf,
} from '../utils/pdfFixtures';

/**
 * Toolbox actions turn the engine services into one call each. These tests
 * cover the positive path (the output really contains what was asked for),
 * the negative path (typed, user-facing messages — never "undefined"), and
 * the boundary cases the toolbox can actually receive from a file picker.
 */

const TINY_PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
);

/** Real text extraction via pdf.js — the only honest way to prove a stamp landed. */
const textOf = async (bytes: Uint8Array): Promise<string> => {
  const pages = await extractAllText(bytes);
  return pages.join('\n');
};

describe('toolbox naming helpers', () => {
  it('derives download stems from real filenames', () => {
    expect(baseName('report.pdf')).toBe('report');
    expect(baseName('Q3 final.v2.pdf')).toBe('Q3 final.v2');
    expect(baseName('no-extension')).toBe('no-extension');
    expect(baseName('.pdf')).toBe('document');
  });

  it('formats byte sizes the way the landing dropzone does', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-4)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB');
  });
});

describe('runUnlock', () => {
  it('removes the password and returns an -unlocked copy', async () => {
    const plain = await createSimplePdf(2);
    const locked = await encrypt(plain, { userPassword: 'open-sesame', ownerPassword: 'owner' });
    const [output] = await runUnlock({ name: 'report.pdf', bytes: locked }, 'open-sesame');
    expect(output!.name).toBe('report-unlocked.pdf');
    expect(await pageCountOf(output!.bytes)).toBe(2);
    expect(await isEncrypted(output!.bytes)).toBe(false);
  });

  it('rejects a wrong password with an actionable message', async () => {
    const plain = await createSimplePdf(1);
    const locked = await encrypt(plain, { userPassword: 'right', ownerPassword: 'owner' });
    await expect(runUnlock({ name: 'a.pdf', bytes: locked }, 'wrong')).rejects.toThrow(
      /password/i,
    );
  });

  it('rejects an empty file before touching the engine', async () => {
    await expect(runUnlock({ name: 'a.pdf', bytes: createEmptyPdf() }, 'x')).rejects.toThrow(
      /empty/i,
    );
  });

  it('rejects bytes that are not a PDF', async () => {
    await expect(
      runUnlock({ name: 'fake.pdf', bytes: createFakePdfBytes() }, 'x'),
    ).rejects.toThrow(/valid PDF|password/i);
  });
});

describe('runProtect', () => {
  it('produces an encrypted copy that needs the open password', async () => {
    const plain = await createSimplePdf(2);
    const [output] = await runProtect(
      { name: 'report.pdf', bytes: plain },
      { userPassword: 'letmein', ownerPassword: 'owner' },
    );
    expect(output!.name).toBe('report-protected.pdf');
    expect(await isEncrypted(output!.bytes)).toBe(true);
    // The plaintext is unreachable without the password.
    await expect(PDFDocument.load(output!.bytes)).rejects.toThrow();
  });

  it('refuses to run with no password at all', async () => {
    const plain = await createSimplePdf(1);
    await expect(
      runProtect({ name: 'a.pdf', bytes: plain }, { userPassword: '' }),
    ).rejects.toThrow(/password/i);
  });

  it('accepts an owner-only password (viewable, restricted)', async () => {
    const plain = await createSimplePdf(1);
    const [output] = await runProtect(
      { name: 'a.pdf', bytes: plain },
      { userPassword: '', ownerPassword: 'owner', printing: false, copying: false },
    );
    expect(await isEncrypted(output!.bytes)).toBe(true);
  });
});

describe('runCompress', () => {
  it('reports the before/after sizes it actually produced', async () => {
    const plain = await createSimplePdf(6);
    const [output] = await runCompress({ name: 'big.pdf', bytes: plain }, 'high');
    expect(output!.name).toBe('big-compressed-high.pdf');
    const outcome = output as typeof output & {
      originalSize: number;
      compressedSize: number;
      savingsPercent: number;
    };
    expect(outcome.originalSize).toBe(plain.length);
    expect(outcome.compressedSize).toBe(output!.bytes.length);
    expect(outcome.savingsPercent).toBeGreaterThanOrEqual(0);
    expect(output!.detail).toMatch(/smaller|optimal/i);
    expect(await pageCountOf(output!.bytes)).toBe(6);
  });

  it('rejects empty and junk input', async () => {
    await expect(runCompress({ name: 'a.pdf', bytes: createEmptyPdf() }, 'low')).rejects.toThrow(
      /empty/i,
    );
    await expect(
      runCompress({ name: 'a.pdf', bytes: createFakePdfBytes() }, 'low'),
    ).rejects.toThrow(/PDF/i);
  });
});

describe('runMerge', () => {
  it('concatenates documents in the given order', async () => {
    const first = await createSimplePdf(2, 'First');
    const second = await createSimplePdf(3, 'Second');
    const [output] = await runMerge([
      { name: 'first.pdf', bytes: first },
      { name: 'second.pdf', bytes: second },
    ]);
    expect(output!.name).toBe('first-merged.pdf');
    expect(await pageCountOf(output!.bytes)).toBe(5);
    expect(output!.detail).toContain('5 pages');
  });

  it('requires at least two files', async () => {
    const one = await createSimplePdf(1);
    await expect(runMerge([{ name: 'a.pdf', bytes: one }])).rejects.toThrow(/at least two/i);
    await expect(runMerge([])).rejects.toThrow(/at least two/i);
  });

  it('merges a locked document when its password is supplied', async () => {
    const plain = await createSimplePdf(2);
    const locked = await encrypt(plain, { userPassword: 'pw', ownerPassword: 'owner' });
    const open = await createSimplePdf(1);
    const [output] = await runMerge([
      { name: 'open.pdf', bytes: open },
      { name: 'locked.pdf', bytes: locked, password: 'pw' },
    ]);
    expect(await pageCountOf(output!.bytes)).toBe(3);
  });

  it('merges two files that have DIFFERENT passwords', async () => {
    const first = await encrypt(await createSimplePdf(2), {
      userPassword: 'alpha',
      ownerPassword: 'owner-a',
    });
    const second = await encrypt(await createSimplePdf(3), {
      userPassword: 'beta',
      ownerPassword: 'owner-b',
    });
    const [output] = await runMerge([
      { name: 'a.pdf', bytes: first, password: 'alpha' },
      { name: 'b.pdf', bytes: second, password: 'beta' },
    ]);
    expect(await pageCountOf(output!.bytes)).toBe(5);
  });

  it('rejects when one of several passwords is wrong', async () => {
    const first = await encrypt(await createSimplePdf(1), {
      userPassword: 'alpha',
      ownerPassword: 'owner-a',
    });
    const second = await encrypt(await createSimplePdf(1), {
      userPassword: 'beta',
      ownerPassword: 'owner-b',
    });
    await expect(
      runMerge([
        { name: 'a.pdf', bytes: first, password: 'alpha' },
        { name: 'b.pdf', bytes: second, password: 'wrong' },
      ]),
    ).rejects.toThrow(/password/i);
  });

  it('asks for a password when a locked document has none', async () => {
    const plain = await createSimplePdf(1);
    const locked = await encrypt(plain, { userPassword: 'pw', ownerPassword: 'owner' });
    const open = await createSimplePdf(1);
    await expect(
      runMerge([
        { name: 'open.pdf', bytes: open },
        { name: 'locked.pdf', bytes: locked },
      ]),
    ).rejects.toThrow(/password/i);
  });
});

describe('runSplit', () => {
  it('splits by ranges into one ZIP when there are several files', async () => {
    const pdf = await createSimplePdf(5);
    const [output] = await runSplit({ name: 'report.pdf', bytes: pdf }, {
      kind: 'ranges',
      ranges: '1-2, 4',
    });
    expect(output!.mimeType).toBe('application/zip');
    expect(output!.name).toMatch(/\.zip$/);
    expect(output!.detail).toContain('2 files');
  });

  it('returns the PDF directly when a range yields a single file', async () => {
    const pdf = await createSimplePdf(5);
    const [output] = await runSplit({ name: 'report.pdf', bytes: pdf }, {
      kind: 'ranges',
      ranges: '2',
    });
    expect(output!.mimeType).toBeUndefined();
    expect(output!.name).toBe('report-p2.pdf');
    expect(await pageCountOf(output!.bytes)).toBe(1);
  });

  it('splits every N pages', async () => {
    const pdf = await createSimplePdf(5);
    const [output] = await runSplit({ name: 'report.pdf', bytes: pdf }, { kind: 'every', every: 2 });
    expect(output!.mimeType).toBe('application/zip');
  });

  it('splits odd and even pages', async () => {
    const pdf = await createSimplePdf(5);
    const [output] = await runSplit({ name: 'report.pdf', bytes: pdf }, { kind: 'odd-even' });
    expect(output!.mimeType).toBe('application/zip');
  });

  it.each([
    ['0', /page 0|starts at 1/i],
    ['-5', /negative/i],
    ['999-1000', /outside|page count|out of/i],
    ['abc', /not a valid page/i],
    ['5-2', /reversed/i],
    ['', /at least one page/i],
  ])('rejects the invalid range %j with a clear message', async (ranges, pattern) => {
    const pdf = await createSimplePdf(5);
    await expect(
      runSplit({ name: 'a.pdf', bytes: pdf }, { kind: 'ranges', ranges }),
    ).rejects.toThrow(pattern);
  });

  it('rejects a non-positive page count for "every N"', async () => {
    const pdf = await createSimplePdf(3);
    await expect(
      runSplit({ name: 'a.pdf', bytes: pdf }, { kind: 'every', every: 0 }),
    ).rejects.toThrow(/at least 1/i);
  });

  it('rejects an empty file', async () => {
    await expect(
      runSplit({ name: 'a.pdf', bytes: createEmptyPdf() }, { kind: 'odd-even' }),
    ).rejects.toThrow(/empty/i);
  });

  it('names split archives after the document stem and disambiguates duplicate ranges', async () => {
    const pdf = await createSimplePdf(3);
    const [output] = await runSplit(
      { name: 'quarterly.pdf', bytes: pdf },
      { kind: 'ranges', ranges: '1, 1' },
    );
    expect(output!.name).toBe('quarterly-split.zip');
    expect(output!.mimeType).toBe('application/zip');
  });

  it('surfaces corrupt or locked PDF errors instead of bogus out-of-range messages', async () => {
    await expect(
      runSplit({ name: 'bad.pdf', bytes: createFakePdfBytes() }, { kind: 'ranges', ranges: '1' }),
    ).rejects.toThrow(/PDF/i);
    const locked = await encrypt(await createSimplePdf(2), {
      userPassword: 'secret',
      ownerPassword: 'owner',
    });
    await expect(
      runSplit({ name: 'locked.pdf', bytes: locked }, { kind: 'ranges', ranges: '1' }),
    ).rejects.toThrow(/password/i);
  });

  it('formats range errors without doubled quotation marks', async () => {
    const pdf = await createSimplePdf(3);
    const err = await runSplit(
      { name: 'a.pdf', bytes: pdf },
      { kind: 'ranges', ranges: '0' },
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain('"0"');
    expect((err as Error).message).not.toContain('""0""');
  });
});

describe('runExtract', () => {
  it('keeps exactly the pages listed, in the given order', async () => {
    const pdf = await createSimplePdf(6);
    const [output] = await runExtract({ name: 'report.pdf', bytes: pdf }, '3, 1');
    expect(await pageCountOf(output!.bytes)).toBe(2);
    expect(output!.name).toBe('report-p3-1.pdf');
  });

  it('surfaces range errors', async () => {
    const pdf = await createSimplePdf(2);
    await expect(runExtract({ name: 'a.pdf', bytes: pdf }, '9')).rejects.toThrow(/outside/i);
  });

  it('reports corrupt or locked inputs honestly during extract', async () => {
    await expect(
      runExtract({ name: 'corrupt.pdf', bytes: createFakePdfBytes() }, '1'),
    ).rejects.toThrow(/PDF/i);
    const locked = await encrypt(await createSimplePdf(2), {
      userPassword: 'pw',
      ownerPassword: 'owner',
    });
    await expect(runExtract({ name: 'locked.pdf', bytes: locked }, '1')).rejects.toThrow(
      /password/i,
    );
  });
});

describe('runImagesToPdf', () => {
  it('wraps images into pages', async () => {
    const [output] = await runImagesToPdf(
      [
        { name: 'scan.png', bytes: TINY_PNG },
        { name: 'scan2.png', bytes: TINY_PNG },
      ],
      { pageSize: 'a4' },
    );
    expect(output!.name).toBe('scan-images.pdf');
    expect(await pageCountOf(output!.bytes)).toBe(2);
  });

  it('rejects an empty selection and unknown formats', async () => {
    await expect(runImagesToPdf([])).rejects.toThrow(/at least one image/i);
    await expect(
      runImagesToPdf([{ name: 'x.bmp', bytes: new Uint8Array([1, 2, 3, 4]) }]),
    ).rejects.toThrow(/not a PNG, JPEG, or WebP/i);
  });

  it('clamps oversized margins safely on fixed page presets', async () => {
    const [output] = await runImagesToPdf(
      [{ name: 'scan.png', bytes: TINY_PNG }],
      { pageSize: 'a4', margin: 900 },
    );
    expect(await pageCountOf(output!.bytes)).toBe(1);
  });
});

describe('runWatermark', () => {
  it('stamps every page and names the output', async () => {
    const pdf = await createSimplePdf(3);
    const [output] = await runWatermark(
      { name: 'draft.pdf', bytes: pdf },
      { text: 'CONFIDENTIAL' },
    );
    expect(output!.name).toBe('draft-watermarked.pdf');
    expect(await pageCountOf(output!.bytes)).toBe(3);
    expect(output!.detail).toContain('every page');
    expect(await textOf(output!.bytes)).toContain('CONFIDENTIAL');
  });

  it('can target only the first page', async () => {
    const pdf = await createSimplePdf(3);
    const [output] = await runWatermark(
      { name: 'draft.pdf', bytes: pdf },
      { text: 'DRAFT', allPages: false },
    );
    expect(output!.detail).toContain('first page');
  });

  it('draws an image watermark when one is supplied', async () => {
    const pdf = await createSimplePdf(2);
    const [output] = await runWatermark(
      { name: 'draft.pdf', bytes: pdf },
      { text: '', image: { bytes: TINY_PNG, scale: 0.5 } },
    );
    expect(output!.detail).toContain('Image watermark');
    const doc = await PDFDocument.load(output!.bytes);
    expect(doc.getPageCount()).toBe(2);
    const xobjects = doc.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'));
    expect(xobjects, 'expected an embedded image XObject').toBeDefined();
  });

  it('rejects a watermark image that is not PNG or JPEG', async () => {
    const pdf = await createSimplePdf(1);
    await expect(
      runWatermark(
        { name: 'a.pdf', bytes: pdf },
        { text: '', image: { bytes: new Uint8Array([1, 2, 3, 4]) } },
      ),
    ).rejects.toThrow(/PNG or JPEG/i);
  });

  it('requires watermark text', async () => {
    const pdf = await createSimplePdf(1);
    await expect(
      runWatermark({ name: 'a.pdf', bytes: pdf }, { text: '   ' }),
    ).rejects.toThrow(/watermark text, or choose an image/i);
  });
});

describe('runPageNumbers', () => {
  it('numbers every page with the template', async () => {
    const pdf = await createSimplePdf(4);
    const [output] = await runPageNumbers(
      { name: 'doc.pdf', bytes: pdf },
      { position: 'bottom-center' },
    );
    expect(output!.name).toBe('doc-numbered.pdf');
    expect(await pageCountOf(output!.bytes)).toBe(4);
    expect(await textOf(output!.bytes)).toContain('Page 1 of 4');
  });

  it('honours a custom start page', async () => {
    const pdf = await createSimplePdf(2);
    const [output] = await runPageNumbers(
      { name: 'doc.pdf', bytes: pdf },
      { position: 'top-right', startAt: 5, template: '{n}/{total}' },
    );
    expect(await textOf(output!.bytes)).toContain('5/2');
  });
});