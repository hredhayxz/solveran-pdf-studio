// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { PageCanvas } from '../../src/features/editor/CanvasStage';
import {
  getAnnotationsFor,
  getEditorState,
  loadDocument,
  resetEditorStore,
  setTool,
  undo,
} from '../../src/features/editor/store';
import { pageToScreen } from '../../src/features/editor/coordinates';
import type { PageDims } from '../../src/features/editor/coordinates';
import {
  classifyFontFamily,
  getPageTextItems,
  hitTestTextItem,
  resetPageTextCache,
} from '../../src/features/editor/pageTextItems';
import { createSimplePdf } from '../utils/pdfFixtures';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { TextAnnotation, WhiteoutAnnotation } from '../../src/features/editor/types';

/**
 * "Click existing text to edit it" — the promise on the landing page's Edit
 * Text card. The page's text runs are extracted in un-rotated page space and
 * hit-tested on pointer-down: a hit lays a whiteout over the original run and
 * an editable copy of the same string on top, as ONE undo step.
 *
 * jsdom has no canvas backend, which is fine: none of this touches pixels.
 */

const DIMS: PageDims = { width: 595.28, height: 841.89 };
/** Canvas CSS size the mocked bounding rect reports. */
const CANVAS_W = 595;
const CANVAS_H = 842;

class PointerEventShim extends MouseEvent {
  readonly pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}
if (typeof window.PointerEvent !== 'function') {
  Object.defineProperty(window, 'PointerEvent', {
    value: PointerEventShim,
    configurable: true,
    writable: true,
  });
}

function mountCanvas() {
  const page = getEditorState().document!.pages[0]!;
  render(<PageCanvas pageId={page.id} dims={DIMS} />);
  const canvas = screen.getByTestId('page-canvas');
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: CANVAS_W,
    height: CANVAS_H,
    right: CANVAS_W,
    bottom: CANVAS_H,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);
  return { canvas, pageId: page.id };
}

/** Let the cached text-layer promise settle into component state. */
async function flushTextLayer(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe('page text items', () => {
  beforeEach(() => {
    resetEditorStore();
    resetPageTextCache();
  });

  it('extracts the runs a real PDF draws, in page space', async () => {
    const bytes = await createSimplePdf(3);
    // No document loaded here: the extractor takes an explicit cache key.
    const items = await getPageTextItems('adhoc:primary:0:-1', bytes, 0);
    expect(items.length).toBeGreaterThan(0);
    const pageOne = items.find((item) => item.text.includes('Page 1 of 3'));
    expect(pageOne).toBeDefined();
    expect(pageOne!.fontSize).toBeGreaterThan(10);
    // Inside the page, above the middle — where the fixture draws it.
    expect(pageOne!.x).toBeGreaterThan(40);
    expect(pageOne!.x).toBeLessThan(DIMS.width);
    expect(pageOne!.y).toBeGreaterThan(DIMS.height / 2);
  });

  it('caches per source page and returns an empty list for a blank page index', async () => {
    const bytes = await createSimplePdf(1);
    const first = getPageTextItems('primary:0:-1', bytes, 0);
    const second = getPageTextItems('primary:0:-1', bytes, 0);
    expect(first).toBe(second);
    await expect(getPageTextItems('primary:0:-1', bytes, 9)).resolves.toEqual([]);
  });

  it('captures the fill colour of each text run', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    page.drawText('RED HEADING', { x: 60, y: 760, size: 24, font, color: rgb(0.85, 0.1, 0.1) });
    page.drawText('Black body text', { x: 60, y: 720, size: 12, font, color: rgb(0, 0, 0) });
    page.drawText('Blue note', { x: 60, y: 690, size: 12, font, color: rgb(0.05, 0.2, 0.8) });

    const items = await getPageTextItems('colours', await doc.save(), 0);
    const red = items.find((item) => item.text.includes('RED'))!;
    const black = items.find((item) => item.text.includes('Black'))!;
    const blue = items.find((item) => item.text.includes('Blue'))!;
    expect(red.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(red.color).not.toBe(black.color);
    expect(blue.color).not.toBe(red.color);
    // Red has the largest red channel, blue the largest blue channel.
    expect(Number.parseInt(red.color!.slice(1, 3), 16)).toBeGreaterThan(
      Number.parseInt(red.color!.slice(3, 5), 16),
    );
    expect(Number.parseInt(blue.color!.slice(5, 7), 16)).toBeGreaterThan(
      Number.parseInt(blue.color!.slice(1, 3), 16),
    );
  });

  it('maps pdf.js generic families onto the closest standard font', () => {
    expect(classifyFontFamily('serif')).toBe('times');
    expect(classifyFontFamily('Times New Roman, serif')).toBe('times');
    expect(classifyFontFamily('sans-serif')).toBe('helvetica');
    expect(classifyFontFamily('monospace')).toBe('courier');
    expect(classifyFontFamily(undefined)).toBe('helvetica');
    // "sans-serif" must never be classified as serif.
    expect(classifyFontFamily('sans-serif')).not.toBe('times');
  });

  it('hit-tests the topmost item containing the point', () => {
    const items = [
      { text: 'under', fontFamily: 'helvetica' as const, x: 10, y: 10, width: 100, height: 20, fontSize: 12 },
      { text: 'over', fontFamily: 'helvetica' as const, x: 20, y: 12, width: 40, height: 16, fontSize: 12 },
    ];
    expect(hitTestTextItem(items, { x: 30, y: 20 })?.text).toBe('over');
    expect(hitTestTextItem(items, { x: 90, y: 20 })?.text).toBe('under');
    expect(hitTestTextItem(items, { x: 300, y: 300 })).toBeNull();
  });
});

describe('text-layer caching', () => {
  beforeEach(() => {
    resetEditorStore();
    resetPageTextCache();
  });

  it('does not reuse a text layer across different documents', async () => {
    const first = await createSimplePdf(3);
    await loadDocument(first, 'first.pdf');
    const firstId = getEditorState().document!.id;
    const firstItems = await getPageTextItems(`${firstId}:primary:0:-1`, first, 0);
    expect(firstItems.some((item) => item.text.includes('Page 1 of 3'))).toBe(true);

    const second = await createSimplePdf(1);
    await loadDocument(second, 'second.pdf');
    const secondId = getEditorState().document!.id;
    // Distinct identity is what keeps the cache honest.
    expect(secondId).not.toBe(firstId);
    const secondItems = await getPageTextItems(`${secondId}:primary:0:-1`, second, 0);
    expect(secondItems.some((item) => item.text.includes('Page 1 of 1'))).toBe(true);
  });
});

describe('clicking existing text with the text tool', () => {
  beforeEach(() => {
    resetEditorStore();
    resetPageTextCache();
  });

  it('lays a whiteout plus an editable copy of the run, in one undo step', async () => {
    const bytes = await createSimplePdf(2);
    await loadDocument(bytes, 'fixture.pdf');
    // Pre-warm the exact cache key the component asks for, so the layer is
    // ready by the time we click.
    const docId = getEditorState().document!.id;
    const items = await getPageTextItems(`${docId}:primary:0:-1`, bytes, 0);
    const target = items.find((item) => item.text.includes('Page 1 of 2')) ?? items[0]!;

    const { canvas, pageId } = mountCanvas();
    await flushTextLayer();
    act(() => setTool('text'));

    const centre = pageToScreen(
      { x: target.x + target.width / 2, y: target.y + target.height / 2 },
      DIMS,
      0,
      1,
    );
    fireEvent.pointerDown(canvas, {
      button: 0,
      clientX: centre.x,
      clientY: centre.y,
      pointerId: 1,
    });

    const annotations = getAnnotationsFor(pageId);
    expect(annotations).toHaveLength(2);

    const [whiteout, text] = annotations as [WhiteoutAnnotation, TextAnnotation];
    expect(whiteout.kind).toBe('whiteout');
    expect(text.kind).toBe('text');
    expect(text.text).toBe(target.text);
    expect(text.style?.fontSize).toBeCloseTo(target.fontSize, 0);
    if (target.color) expect(text.style?.color).toBe(target.color);
    // The whiteout covers the run it replaces.
    expect(whiteout.x).toBeLessThanOrEqual(text.x);
    expect(whiteout.y).toBeLessThanOrEqual(text.y);
    expect(whiteout.width).toBeGreaterThanOrEqual(text.width);

    // One undo removes the pair together.
    undo();
    expect(getAnnotationsFor(pageId)).toHaveLength(0);
  });

  it('still adds a blank text box when the click misses every run', async () => {
    const bytes = await createSimplePdf(2);
    await loadDocument(bytes, 'fixture.pdf');
    await getPageTextItems(`${getEditorState().document!.id}:primary:0:-1`, bytes, 0);

    const { canvas, pageId } = mountCanvas();
    await flushTextLayer();
    act(() => setTool('text'));

    // Bottom-right corner: the fixture only writes near the top.
    fireEvent.pointerDown(canvas, {
      button: 0,
      clientX: CANVAS_W - 10,
      clientY: CANVAS_H - 10,
      pointerId: 1,
    });

    const annotations = getAnnotationsFor(pageId);
    expect(annotations).toHaveLength(1);
    expect(annotations[0]!.kind).toBe('text');
    expect((annotations[0] as TextAnnotation).text).toBe('');
  });
});