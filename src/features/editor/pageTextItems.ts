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

      items.push({
        text,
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