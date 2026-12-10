import { loadPdfjs, pdfDocumentOptions } from '../../lib/pdf/pdfDocumentService';
import { canvasPointToPage, normalizeRect } from './coordinates';
import type { PageDims } from './coordinates';

/**
 * Text items already present on a PDF page, resolved into the editor's
 * un-rotated page space.
 *
 * This is what makes "click existing text to edit it" honest: pointer-down
 * with the text tool hit-tests these boxes, then lays a whiteout over the
 * original run and a text annotation carrying the same string, size and
 * position. Nothing is rendered to the DOM, so the canvas keeps its exact
 * pixels and there is no invisible layer to keep in sync.
 *
 * Items are cached per source page (bytes are immutable once loaded).
 */

/** Standard-font class that best matches the run's original typeface. */
export type TextFontFamily = 'helvetica' | 'times' | 'courier';

export interface PageTextItem {
  text: string;
  /** Fill colour of the run as `#rrggbb`, when the page exposes one. */
  color?: string;
  /** Best-effort family match, so a replacement does not change typeface. */
  fontFamily: TextFontFamily;
  /** Un-rotated page space, points, origin bottom-left. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Approximate rendered font size in points. */
  fontSize: number;
}

const cache = new Map<string, Promise<PageTextItem[]>>();

/** Test hook: drop cached text layers between suites. */
export function resetPageTextCache(): void {
  cache.clear();
}

interface RawTextItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  fontName?: string;
}

interface RawStyle {
  fontFamily?: string;
}

/**
 * pdf.js reports a generic family per style (e.g. "sans-serif", "serif",
 * "monospace"), which is enough to pick the right standard PDF font. The
 * embedded font itself is not available to pdf-lib, so exact fidelity is not
 * possible — but staying in the right family stops the edit from visibly
 * changing typeface.
 */
export function classifyFontFamily(family: string | undefined): TextFontFamily {
  const value = (family ?? '').toLowerCase();
  if (value.includes('mono') || value.includes('courier')) return 'courier';
  if (value.includes('serif') && !value.includes('sans')) return 'times';
  return 'helvetica';
}

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((channel) => clampChannel(channel).toString(16).padStart(2, '0')).join('')}`;
}

/** Convert a fill-colour operator's arguments to `#rrggbb`, or null. */
function fillColorHex(name: string, args: unknown[]): string | null {
  try {
    if (name === 'setFillRGBColor') {
      const value = String(args[0] ?? '');
      return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
    }
    if (name === 'setFillGray') {
      const gray = Number(args[0]);
      if (!Number.isFinite(gray)) return null;
      const channel = gray * 255;
      return toHex(channel, channel, channel);
    }
    if (name === 'setFillCMYKColor') {
      const c = Number(args[0]);
      const m = Number(args[1]);
      const y = Number(args[2]);
      const k = Number(args[3]);
      if (![c, m, y, k].every(Number.isFinite)) return null;
      return toHex(
        255 * (1 - c) * (1 - k),
        255 * (1 - m) * (1 - k),
        255 * (1 - y) * (1 - k),
      );
    }
  } catch {
    /* Unparseable operator args: no colour. */
  }
  return null;
}

/**
 * Fill colours of the page's text runs, in drawing order.
 *
 * pdf.js's text content carries no colour, but its operator list does: every
 * `showText` runs under the fill colour most recently set. Empty text items are
 * skipped here too, which keeps the two lists aligned for ordinary documents.
 */
interface TextOperators {
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[][] }>;
}

async function textRunColors(
  page: TextOperators,
  reverse: Record<number, string>,
): Promise<string[]> {
  const operatorList = await page.getOperatorList();
  const colors: string[] = [];
  let current: string | null = null;
  for (let index = 0; index < operatorList.fnArray.length; index++) {
    const fn = operatorList.fnArray[index]!;
    const name = reverse[fn];
    if (!name) continue;
    if (name === 'setFillRGBColor' || name === 'setFillGray' || name === 'setFillCMYKColor') {
      current = fillColorHex(name, operatorList.argsArray[index] as unknown[]) ?? current;
    } else if (name === 'showText') {
      colors.push(current ?? '');
    }
  }
  return colors;
}

async function extract(
  bytes: Uint8Array,
  pageIndex: number,
  password?: string,
): Promise<PageTextItem[]> {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument(pdfDocumentOptions(bytes, password));
  try {
    const doc = await task.promise;
    if (pageIndex < 0 || pageIndex >= doc.numPages) return [];
    const page = await doc.getPage(pageIndex + 1);
    // Scale 1, rotation 0: the viewport is the un-rotated page, y-down from
    // the top-left, which is exactly what canvasPointToPage inverts.
    const viewport = page.getViewport({ scale: 1, rotation: 0 });
    const dims: PageDims = { width: viewport.width, height: viewport.height };
    const content = await page.getTextContent();
    const styles = (content.styles ?? {}) as Record<string, RawStyle>;
    const items: PageTextItem[] = [];

    // Colour data comes from the operator list; failure just means no colours.
    const pdfjsOps = (pdfjs as unknown as { OPS?: Record<string, number> }).OPS ?? {};
    const reverseOps: Record<number, string> = {};
    for (const [name, code] of Object.entries(pdfjsOps)) reverseOps[code] = name;
    const colors = await textRunColors(page as TextOperators, reverseOps).catch(
      () => [] as string[],
    );
    let colorCursor = 0;

    for (const raw of content.items as RawTextItem[]) {
      const text = raw.str ?? '';
      if (text.trim().length === 0) continue;
      const transform = raw.transform;
      if (!transform || transform.length < 6) continue;

      const matrix = pdfjs.Util.transform(viewport.transform, transform);
      const fontSize = Math.hypot(matrix[2]!, matrix[3]!);
      if (!Number.isFinite(fontSize) || fontSize <= 0) continue;
      const width = (raw.width ?? 0) * viewport.scale;
      if (!Number.isFinite(width) || width <= 0) continue;

      // Baseline start in viewport space, then the box drawn from the
      // glyph top down to just under the baseline.
      const left = matrix[4]!;
      const baseline = matrix[5]!;
      const top = baseline - fontSize;
      const height = fontSize * 1.2;

      const topLeft = canvasPointToPage({ x: left, y: top }, dims, 0, 1);
      const bottomRight = canvasPointToPage(
        { x: left + width, y: top + height },
        dims,
        0,
        1,
      );
      const box = normalizeRect(topLeft, bottomRight);
      if (box.width <= 0 || box.height <= 0) continue;

      const color = colors[colorCursor++] ?? '';
      items.push({
        text,
        ...(color ? { color } : {}),
        fontFamily: classifyFontFamily(
          raw.fontName ? styles[raw.fontName]?.fontFamily : undefined,
        ),
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        fontSize: Math.round(fontSize * 10) / 10,
      });
    }
    return items;
  } catch {
    // A page with no text layer (scanned image) is a normal outcome.
    return [];
  } finally {
    await task.destroy().catch(() => undefined);
  }
}

/** Cached text items for one source page. */
export function getPageTextItems(
  cacheKey: string,
  bytes: Uint8Array,
  pageIndex: number,
  password?: string,
): Promise<PageTextItem[]> {
  const key = `${cacheKey}#${pageIndex}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const pending = extract(bytes, pageIndex, password);
  cache.set(key, pending);
  return pending;
}

/** Topmost text item containing `point`, or null. */
export function hitTestTextItem(
  items: PageTextItem[],
  point: { x: number; y: number },
): PageTextItem | null {
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index]!;
    if (
      point.x >= item.x &&
      point.x <= item.x + item.width &&
      point.y >= item.y &&
      point.y <= item.y + item.height
    ) {
      return item;
    }
  }
  return null;
}