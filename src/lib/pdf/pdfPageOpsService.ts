import JSZip from 'jszip';
import {
  degrees,
  EncryptedPDFError,
  PDFDocument,
  rgb,
  StandardFonts,
} from 'pdf-lib';
import { chunkedRanges, evenPages, oddPages } from './rangeParser';
import { unlock } from './pdfSecurityService';
import {
  PdfPasswordError,
  PdfParseError,
} from './types';
import type { MergeResult } from './types';
import type { PageNumberOptions } from './types';
import type { SplitResult } from './types';
import type { WatermarkOptions } from './types';

/**
 * Page-operations engine: merge, extract, split, delete, rotate, duplicate,
 * insert, reorder, watermark, page numbers, and zip packaging.
 *
 * Every function is pure bytes-in/bytes-out with no DOM, no network, and no
 * top-level side effects, so it runs identically on the main thread, inside
 * the PDF Web Worker, and in vitest.
 *
 * Documents are always loaded with `ignoreEncryption: false` (pdf-lib cannot
 * read encrypted files). Encrypted inputs surface as `PdfPasswordError`; for
 * merge, an optional per-file password routes through the qpdf WASM engine
 * (`unlock`) before pages are copied. Corrupt/truncated inputs surface as
 * `PdfParseError`.
 */

const MERGE_PASSWORD_MESSAGE =
  'This PDF is password-protected — enter its password to merge it';

const DEFAULT_WATERMARK_ANGLE = 45;
const DEFAULT_WATERMARK_OPACITY = 0.25;
const DEFAULT_WATERMARK_FONT_SIZE = 48;
/** gray(0.5) — muted enough to work on most pages at 0.25 opacity. */
const DEFAULT_WATERMARK_COLOR = rgb(0.5, 0.5, 0.5);

const DEFAULT_PAGE_NUMBER_TEMPLATE = 'Page {n} of {total}';
const PAGE_NUMBER_MARGIN = 28; // ~1 cm at 72 dpi — comfortable page-edge margin.

/* ------------------------------------------------------------------ */
/* Loading                                                             */
/* ------------------------------------------------------------------ */

/**
 * Detect an "encrypted input" load failure. pdf-lib's CJS build transpiles
 * its error classes down to ES5, where `Error.call(this, msg)` returns a
 * fresh plain Error — so `instanceof EncryptedPDFError` is unreliable in
 * Node/vitest (the bundled ESM build is fine). Detect by class identity when
 * it holds, falling back to the stable load-failure message otherwise.
 */
function isEncryptedLoadFailure(error: unknown): boolean {
  if (error instanceof EncryptedPDFError) return true;
  return error instanceof Error && error.message.includes('`PDFDocument.load` is encrypted');
}

/**
 * Load an unencrypted document, mapping pdf-lib load failures to the typed
 * errors the UI handles: encrypted → PdfPasswordError, anything else
 * (ParserSyntaxError, garbage bytes, truncation) → PdfParseError.
 */
async function loadDocument(bytes: Uint8Array): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { ignoreEncryption: false });
  } catch (error) {
    if (isEncryptedLoadFailure(error)) {
      throw new PdfPasswordError(
        'This PDF is password-protected — enter its password first',
      );
    }
    if (error instanceof PdfPasswordError || error instanceof PdfParseError) {
      throw error;
    }
    throw new PdfParseError();
  }
}

/**
 * Merge-only helper: decrypt with the supplied password via qpdf, then load
 * the plaintext result. Wrong passwords surface as PdfPasswordError from
 * `unlock` and propagate unchanged.
 */
async function loadDecrypted(bytes: Uint8Array, password: string): Promise<PDFDocument> {
  const decrypted = await unlock(bytes, password);
  try {
    return await PDFDocument.load(decrypted, { ignoreEncryption: false });
  } catch {
    throw new PdfParseError('This PDF could not be read even with its password');
  }
}

/* ------------------------------------------------------------------ */
/* Validation + page copying helpers                                   */
/* ------------------------------------------------------------------ */

/** Every entry must be an integer in 1..pageCount (1-based). */
function requirePagesInRange(pages: number[], pageCount: number): void {
  for (const page of pages) {
    if (!Number.isInteger(page) || page < 1 || page > pageCount) {
      throw new PdfParseError(
        `Page ${page} is outside this document — it has ${pageCount} page(s).`,
      );
    }
  }
}

/** New document holding exactly `pages` (1-based) copied in the given order. */
async function renderPages(source: PDFDocument, pages: number[]): Promise<Uint8Array> {
  const output = await PDFDocument.create();
  const copied = await output.copyPages(source, pages.map((page) => page - 1));
  for (const page of copied) output.addPage(page);
  return output.save();
}

/** "fixture" + [1,2,3] -> "fixture-p1-3.pdf"; single page -> "fixture-p2.pdf". */
function groupFileName(baseName: string, group: number[]): string {
  const first = group[0]!;
  const last = group[group.length - 1]!;
  return `${baseName}-p${first}${last !== first ? `-${last}` : ''}.pdf`;
}

/* ------------------------------------------------------------------ */
/* Merge                                                               */
/* ------------------------------------------------------------------ */

export async function mergePdfs(
  inputs: Array<{ bytes: Uint8Array; password?: string }>,
): Promise<MergeResult> {
  if (inputs.length === 0) {
    throw new Error('Add at least one PDF to merge');
  }

  const sources: PDFDocument[] = [];
  for (const input of inputs) {
    let source: PDFDocument;
    try {
      source = await PDFDocument.load(input.bytes, { ignoreEncryption: false });
    } catch (error) {
      if (!isEncryptedLoadFailure(error)) {
        throw new PdfParseError();
      }
      if (input.password === undefined) {
        throw new PdfPasswordError(MERGE_PASSWORD_MESSAGE);
      }
      source = await loadDecrypted(input.bytes, input.password);
    }
    sources.push(source);
  }

  const merged = await PDFDocument.create();
  for (const source of sources) {
    const copied = await merged.copyPages(source, source.getPageIndices());
    for (const page of copied) merged.addPage(page);
  }
  return { bytes: await merged.save(), pageCount: merged.getPageCount() };
}

/* ------------------------------------------------------------------ */
/* Extract / split                                                     */
/* ------------------------------------------------------------------ */

/**
 * Pull pages out of a document, 1-based, duplicates allowed, user order
 * preserved — "[3, 1, 3]" yields a 3-page document of page 3, page 1, page 3.
 */
export async function extractPages(bytes: Uint8Array, pages: number[]): Promise<Uint8Array> {
  const doc = await loadDocument(bytes);
  if (pages.length === 0) {
    throw new PdfParseError('Select at least one page to extract');
  }
  requirePagesInRange(pages, doc.getPageCount());
  return renderPages(doc, pages);
}

/** One output per group, in the caller's order: "1-2, 3" -> two files. */
export async function splitByRanges(
  bytes: Uint8Array,
  groups: number[][],
  baseName: string,
): Promise<SplitResult> {
  const doc = await loadDocument(bytes);
  if (groups.length === 0 || groups.some((group) => group.length === 0)) {
    throw new PdfParseError('Create at least one page range to split into');
  }
  return buildSplitFiles(doc, groups, baseName);
}

/** Chunk the document into `every`-sized files via the shared range parser. */
export async function splitEveryN(
  bytes: Uint8Array,
  every: number,
  baseName: string,
): Promise<SplitResult> {
  const doc = await loadDocument(bytes);
  const groups = chunkedRanges(doc.getPageCount(), every);
  if (groups.length === 0) {
    throw new PdfParseError('This PDF has no pages to split');
  }
  return buildSplitFiles(doc, groups, baseName);
}

/** Two files — odd pages then even pages; empty groups produce no file. */
export async function splitOddEven(
  bytes: Uint8Array,
  baseName: string,
): Promise<SplitResult> {
  const doc = await loadDocument(bytes);
  const pageCount = doc.getPageCount();
  const odd = oddPages(pageCount);
  const even = evenPages(pageCount);
  const files: SplitResult['files'] = [];
  if (odd.length > 0) {
    files.push({
      name: `${baseName}-odd.pdf`,
      bytes: await renderPages(doc, odd),
      pages: odd,
    });
  }
  if (even.length > 0) {
    files.push({
      name: `${baseName}-even.pdf`,
      bytes: await renderPages(doc, even),
      pages: even,
    });
  }
  return { files };
}

async function buildSplitFiles(
  doc: PDFDocument,
  groups: number[][],
  baseName: string,
): Promise<SplitResult> {
  const pageCount = doc.getPageCount();
  for (const group of groups) requirePagesInRange(group, pageCount);
  const files: SplitResult['files'] = [];
  const seenCounts = new Map<string, number>();
  for (const group of groups) {
    const rawName = groupFileName(baseName, group);
    const count = (seenCounts.get(rawName) ?? 0) + 1;
    seenCounts.set(rawName, count);
    const name = count === 1 ? rawName : rawName.replace(/\.pdf$/i, `-copy${count}.pdf`);
    files.push({
      name,
      bytes: await renderPages(doc, group),
      pages: [...group],
    });
  }
  return { files };
}

/* ------------------------------------------------------------------ */
/* Delete / rotate / duplicate / insert / reorder                      */
/* ------------------------------------------------------------------ */

/** Remove the given pages; refusing to remove every page. */
export async function deletePages(bytes: Uint8Array, pages: number[]): Promise<Uint8Array> {
  const doc = await loadDocument(bytes);
  const pageCount = doc.getPageCount();
  if (pages.length === 0) return bytes;
  requirePagesInRange(pages, pageCount);
  const uniqueIndices = [...new Set(pages)]
    .map((page) => page - 1)
    .sort((a, b) => b - a); // Descending so earlier indices stay valid.
  if (uniqueIndices.length === pageCount) {
    throw new Error('Cannot delete every page');
  }
  for (const index of uniqueIndices) doc.removePage(index);
  return doc.save();
}

/** Rotate the given pages clockwise, additive to any existing rotation. */
export async function rotatePages(
  bytes: Uint8Array,
  pages: number[],
  delta: 90 | 180 | 270,
): Promise<Uint8Array> {
  if (delta !== 90 && delta !== 180 && delta !== 270) {
    throw new PdfParseError('Rotation must be 90, 180, or 270 degrees');
  }
  const doc = await loadDocument(bytes);
  if (pages.length === 0) return bytes;
  requirePagesInRange(pages, doc.getPageCount());
  for (const pageNumber of pages) {
    const page = doc.getPage(pageNumber - 1);
    const current = page.getRotation().angle;
    const rotated = (((current + delta) % 360) + 360) % 360;
    page.setRotation(degrees(rotated));
  }
  return doc.save();
}

/** Append copies of the given pages at the end, in the given order. */
export async function duplicatePages(bytes: Uint8Array, pages: number[]): Promise<Uint8Array> {
  const doc = await loadDocument(bytes);
  if (pages.length === 0) return bytes;
  requirePagesInRange(pages, doc.getPageCount());
  const copied = await doc.copyPages(doc, pages.map((page) => page - 1));
  for (const page of copied) doc.addPage(page);
  return doc.save();
}

/**
 * Insert a blank page after `afterPage` (1-based; 0 = before the first page,
 * default = after the last). The blank inherits the size of the page it
 * follows (or the first page when going in front), unless a size is given.
 */
export async function insertBlankPage(
  bytes: Uint8Array,
  afterPage?: number,
  size?: { width: number; height: number },
): Promise<Uint8Array> {
  const doc = await loadDocument(bytes);
  const pageCount = doc.getPageCount();
  const position = afterPage ?? pageCount;
  if (!Number.isInteger(position) || position < 0 || position > pageCount) {
    throw new PdfParseError(
      `Cannot insert after page ${position} — this document has ${pageCount} page(s).`,
    );
  }
  const blankSize = size ?? defaultBlankSize(doc, position);
  doc.insertPage(position, [blankSize.width, blankSize.height]);
  return doc.save();
}

function defaultBlankSize(doc: PDFDocument, position: number): { width: number; height: number } {
  if (doc.getPageCount() === 0) return { width: 595.28, height: 841.89 }; // A4 fallback.
  // The page it follows; position 0 (front of the doc) matches the first page.
  const reference = doc.getPage(Math.max(position - 1, 0));
  const { width, height } = reference.getSize();
  return { width, height };
}

/** Rebuild the document in a new page order; the order must be a permutation. */
export async function reorderPages(bytes: Uint8Array, newOrder: number[]): Promise<Uint8Array> {
  const doc = await loadDocument(bytes);
  const pageCount = doc.getPageCount();
  const isPermutation =
    newOrder.length === pageCount &&
    new Set(newOrder).size === pageCount &&
    newOrder.every((page) => Number.isInteger(page) && page >= 1 && page <= pageCount);
  if (!isPermutation) {
    throw new PdfParseError('Page order must include every page exactly once');
  }
  return renderPages(doc, newOrder);
}

/* ------------------------------------------------------------------ */
/* Watermark / page numbers                                            */
/* ------------------------------------------------------------------ */

/**
 * Standard fonts (Helvetica) are WinAnsi-encoded: pdf-lib throws on text
 * outside Latin-1, so non-WinAnsi characters are replaced with '?' first.
 */
export function sanitizeWinAnsi(text: string): string {
  // WinAnsi/CP1252 holes and control characters are unencodable too — a
  // multi-line watermark ("LINE1\nLINE2") or a stray U+0090 would otherwise
  // crash pdf-lib's font encoder with an untyped error.
  const UNENCODABLE = new Set([
    0x09, 0x0a, 0x0d, // tab, LF, CR
    0x7f,
    0x81, 0x8d, 0x8f, 0x90, 0x9d, // CP1252 holes
  ]);
  let sanitized = '';
  for (const char of text) {
    const codePoint = char.codePointAt(0) ?? 0;
    sanitized += codePoint > 0xff || UNENCODABLE.has(codePoint) ? '?' : char;
  }
  return sanitized;
}

function parseHexColor(hex?: string): { red: number; green: number; blue: number } | undefined {
  if (!hex) return undefined;
  const raw = hex.replace('#', '');
  const expanded = raw.length === 3 ? Array.from(raw, (char) => char + char).join('') : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) return undefined;
  const value = Number.parseInt(expanded, 16);
  return {
    red: ((value >> 16) & 0xff) / 255,
    green: ((value >> 8) & 0xff) / 255,
    blue: (value & 0xff) / 255,
  };
}

/**
 * Draw a centered, diagonal watermark (Helvetica) on every page by default.
 *
 * The draw angle compensates for each page's own /Rotate so the watermark
 * still *looks* 45°-diagonal to the viewer on rotated pages: a page rotated
 * 90° gets its text drawn at (45 - 90) = -45° in unrotated space.
 */
export async function addWatermark(bytes: Uint8Array, options: WatermarkOptions): Promise<Uint8Array> {
  const doc = await loadDocument(bytes);
  const targets = options.allPages === false ? doc.getPages().slice(0, 1) : doc.getPages();

  if (options.image) {
    const embedded = await embedWatermarkImage(doc, options.image.bytes);
    const opacity = options.image.opacity ?? options.opacity ?? DEFAULT_WATERMARK_OPACITY;
    const scale = Math.min(1, Math.max(0.05, options.image.scale ?? 0.4));
    for (const page of targets) {
      const box = page.getMediaBox();
      const width = box.width * scale;
      const height = width * (embedded.height / embedded.width);
      // Centre the image, then rotate about the page centre so the watermark
      // reads as a diagonal stamp like the text one does.
      const angle = options.angle ?? DEFAULT_WATERMARK_ANGLE;
      const drawAngle = angle - page.getRotation().angle;
      const drawRadians = (drawAngle * Math.PI) / 180;
      const x = box.x + (box.width - width) / 2;
      const y = box.y + (box.height - height) / 2;
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      // pdf-lib rotates around the draw origin; shift so the image centre
      // stays on the page centre after rotation.
      const dx = x - cx;
      const dy = y - cy;
      const rotatedX = cx + dx * Math.cos(drawRadians) - dy * Math.sin(drawRadians);
      const rotatedY = cy + dx * Math.sin(drawRadians) + dy * Math.cos(drawRadians);
      page.drawImage(embedded, {
        x: rotatedX,
        y: rotatedY,
        width,
        height,
        opacity,
        rotate: degrees(drawAngle),
      });
    }
    return doc.save();
  }

  const font = await doc.embedFont(StandardFonts.Helvetica);
  const text = sanitizeWinAnsi(options.text);
  const fontSize = options.fontSize ?? DEFAULT_WATERMARK_FONT_SIZE;
  const opacity = options.opacity ?? DEFAULT_WATERMARK_OPACITY;
  const angle = options.angle ?? DEFAULT_WATERMARK_ANGLE;
  const color = parseHexColor(options.color) ?? DEFAULT_WATERMARK_COLOR;
  const textWidth = font.widthOfTextAtSize(text, fontSize);

  for (const page of targets) {
    // MediaBox (not getSize()) — drawText coordinates are absolute user
    // space, so pages whose box isn't anchored at (0,0) need the offset.
    const box = page.getMediaBox();
    const drawAngle = angle - page.getRotation().angle;
    const drawRadians = (drawAngle * Math.PI) / 180;
    // Anchor so the midpoint of the rotated text sits at the page center.
    const x = box.x + box.width / 2 - Math.cos(drawRadians) * (textWidth / 2);
    const y = box.y + box.height / 2 - Math.sin(drawRadians) * (textWidth / 2);
    page.drawText(text, {
      x,
      y,
      size: fontSize,
      font,
      color: rgb(color.red, color.green, color.blue),
      opacity,
      rotate: degrees(drawAngle),
    });
  }
  return doc.save();
}

/** Embed a PNG or JPEG for an image watermark, rejecting anything else. */
async function embedWatermarkImage(doc: PDFDocument, bytes: Uint8Array) {
  const isPng =
    bytes.length > 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isJpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (isPng) return doc.embedPng(bytes);
  if (isJpeg) return doc.embedJpg(bytes);
  throw new PdfParseError('The watermark image must be a PNG or JPEG.');
}

/** Stamp "Page {n} of {total}"-style labels from the configured corner. */
export async function addPageNumbers(
  bytes: Uint8Array,
  options: PageNumberOptions,
): Promise<Uint8Array> {
  const doc = await loadDocument(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontSize = options.fontSize ?? 12;
  const startAt = options.startAt ?? 1;
  const pages = doc.getPages();

  for (const [index, page] of pages.entries()) {
    const label = sanitizeWinAnsi(
      (options.template ?? DEFAULT_PAGE_NUMBER_TEMPLATE)
        .replaceAll('{n}', String(startAt + index))
        .replaceAll('{total}', String(pages.length)),
    );
    const box = page.getMediaBox();
    const labelWidth = font.widthOfTextAtSize(label, fontSize);
    const { x, y } = pageNumberPosition(options.position, box.width, box.height, labelWidth, fontSize);
    page.drawText(label, { x: box.x + x, y: box.y + y, size: fontSize, font });
  }
  return doc.save();
}

function pageNumberPosition(
  position: PageNumberOptions['position'],
  width: number,
  height: number,
  labelWidth: number,
  fontSize: number,
): { x: number; y: number } {
  switch (position) {
    case 'bottom-left':
      return { x: PAGE_NUMBER_MARGIN, y: PAGE_NUMBER_MARGIN };
    case 'bottom-center':
      return { x: (width - labelWidth) / 2, y: PAGE_NUMBER_MARGIN };
    case 'bottom-right':
      return { x: width - PAGE_NUMBER_MARGIN - labelWidth, y: PAGE_NUMBER_MARGIN };
    case 'top-center':
      return { x: (width - labelWidth) / 2, y: height - PAGE_NUMBER_MARGIN - fontSize };
    case 'top-right':
      return { x: width - PAGE_NUMBER_MARGIN - labelWidth, y: height - PAGE_NUMBER_MARGIN - fontSize };
  }
}

/* ------------------------------------------------------------------ */
/* Zip packaging                                                       */
/* ------------------------------------------------------------------ */

/** Bundle outputs for download; duplicate names are a caller bug, so we throw. */
export async function zipFiles(
  files: Array<{ name: string; bytes: Uint8Array }>,
  level = 6,
): Promise<Uint8Array> {
  const seen = new Set<string>();
  for (const file of files) {
    if (seen.has(file.name)) {
      throw new Error(`Duplicate file name in archive: ${file.name}`);
    }
    seen.add(file.name);
  }
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.name, file.bytes);
  }
  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level },
  });
}
