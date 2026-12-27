import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { CanvasStage, PageCanvas } from '../../src/features/editor/CanvasStage';
import {
  addAnnotation,
  getAnnotationsFor,
  getEditorState,
  loadDocument,
  requestFitWidth,
  resetEditorStore,
  rotatePage,
  setTool,
  setZoom,
  undo,
} from '../../src/features/editor/store';
import {
  normalizeRect,
  pageToScreen,
  renderedSize,
  screenToPage,
} from '../../src/features/editor/coordinates';
import type { PageDims } from '../../src/features/editor/coordinates';
import { nextAnnotationId } from '../../src/features/editor/types';
import type {
  Annotation,
  ImageAnnotation,
  LinkAnnotation,
  PenAnnotation,
  TextAnnotation,
} from '../../src/features/editor/types';
import { createSimplePdf } from '../utils/pdfFixtures';

/**
 * Canvas stage contract tests (DOM-only):
 *
 * jsdom has no canvas 2D backend, so the pdf.js raster and every paint path
 * are exercised through their guards — the suite pins the parts that are real
 * here: CSS/backing-store sizing, pointer→page coordinate math, store commits
 * (kinds, defaults, bboxes), live-preview isolation, selection + keyboard
 * deletion, and the one-history-entry-per-gesture rule.
 */

const DIMS: PageDims = { width: 595.28, height: 841.89 };

/**
 * jsdom 26 has no window.PointerEvent, so fireEvent.pointerDown degrades to a
 * plain Event and silently drops clientX/button — in a browser those always
 * arrive. Shims in the minimal constructor so pointer interactions under test
 * flow through React exactly as they do for real users.
 */
class PointerEventShim extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly isPrimary: boolean;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
    this.pointerType = init.pointerType ?? '';
    this.isPrimary = init.isPrimary ?? false;
  }
}
if (typeof window.PointerEvent !== 'function') {
  Object.defineProperty(window, 'PointerEvent', {
    value: PointerEventShim,
    configurable: true,
    writable: true,
  });
}

function mountPageCanvas() {
  const pageId = getEditorState().document!.pages[0]!.id;
  render(<PageCanvas pageId={pageId} dims={DIMS} />);
  const canvas = screen.getByTestId('page-canvas');
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 595,
    height: 842,
    right: 595,
    bottom: 842,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);
  return { pageId, canvas };
}

function seedAnnotation(patch: Partial<Annotation> & { kind: Annotation['kind'] }): Annotation {
  return {
    id: nextAnnotationId(),
    x: 100,
    y: 600,
    width: 200,
    height: 100,
    createdAt: 0,
    ...patch,
  } as Annotation;
}

function drag(
  canvas: HTMLElement,
  from: { clientX: number; clientY: number },
  to: { clientX: number; clientY: number },
  via: Array<{ clientX: number; clientY: number }> = [],
): void {
  fireEvent.pointerDown(canvas, { ...from, button: 0, pointerId: 1 });
  for (const mid of via) {
    fireEvent.pointerMove(canvas, { ...mid, button: 0, pointerId: 1 });
  }
  if (to !== from) fireEvent.pointerMove(canvas, { ...to, button: 0, pointerId: 1 });
  fireEvent.pointerUp(canvas, { ...to, button: 0, pointerId: 1 });
}

describe('PageCanvas', () => {
  beforeEach(async () => {
    resetEditorStore();
    // jsdom provides no 2D backend — pin the DOM-only guard explicitly (also
    // silences jsdom's "Not implemented" virtual-console noise).
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    await loadDocument(await createSimplePdf(1), 'canvas.pdf');
  });

  it('exposes the page id and sizes the canvas to renderedSize at the active zoom', () => {
    const { pageId } = mountPageCanvas();
    const canvas = screen.getByTestId('page-canvas');
    expect(canvas.getAttribute('data-page-id')).toBe(pageId);

    const atZoom = renderedSize(DIMS, 0, getEditorState().zoom);
    expect(canvas.style.width).toBe(`${atZoom.width}px`);
    expect(canvas.style.height).toBe(`${atZoom.height}px`);
    // Backing store = CSS px × devicePixelRatio (1 under jsdom, capped at 2).
    expect(canvas.getAttribute('width')).toBe(String(Math.round(atZoom.width * 1)));
    expect(canvas.getAttribute('height')).toBe(String(Math.round(atZoom.height * 1)));

    act(() => setZoom(2));
    const zoomed = renderedSize(DIMS, 0, 2);
    expect(canvas.style.width).toBe(`${zoomed.width}px`);
    expect(canvas.style.height).toBe(`${zoomed.height}px`);
  });

  it('commits a whiteout drag in page-space coordinates matching screenToPage math', () => {
    const { pageId, canvas } = mountPageCanvas();
    act(() => setTool('whiteout'));

    drag(canvas, { clientX: 100, clientY: 200 }, { clientX: 300, clientY: 400 });

    const annotations = getAnnotationsFor(pageId);
    expect(annotations).toHaveLength(1);
    expect(annotations[0]!.kind).toBe('whiteout');
    const expected = normalizeRect(
      screenToPage({ x: 100, y: 200 }, DIMS, 0, 1),
      screenToPage({ x: 300, y: 400 }, DIMS, 0, 1),
    );
    expect(annotations[0]!.x).toBeCloseTo(expected.x, 5);
    expect(annotations[0]!.y).toBeCloseTo(expected.y, 5);
    expect(annotations[0]!.width).toBeCloseTo(expected.width, 5);
    expect(annotations[0]!.height).toBeCloseTo(expected.height, 5);
  });

  it('commits pen strokes with every sampled point plus their bbox', () => {
    const { pageId, canvas } = mountPageCanvas();
    act(() => setTool('pen'));

    drag(
      canvas,
      { clientX: 100, clientY: 700 },
      { clientX: 210, clientY: 810 },
      [
        { clientX: 150, clientY: 750 },
        { clientX: 180, clientY: 790 },
      ],
    );

    const stroke = getAnnotationsFor(pageId)[0]! as PenAnnotation;
    expect(stroke.kind).toBe('pen');
    expect(stroke.points.length).toBeGreaterThanOrEqual(3);
    const box = boundingRectOf(stroke.points);
    expect(stroke.x).toBeCloseTo(box.x, 5);
    expect(stroke.y).toBeCloseTo(box.y, 5);
    expect(stroke.width).toBeCloseTo(box.width, 5);
    expect(stroke.height).toBeCloseTo(box.height, 5);
  });

  it('keeps drags as local previews until pointerup commits them to the store', () => {
    const { pageId, canvas } = mountPageCanvas();
    act(() => setTool('highlighter'));

    fireEvent.pointerDown(canvas, { clientX: 100, clientY: 200, button: 0, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 160, clientY: 260, button: 0, pointerId: 1 });
    expect(getAnnotationsFor(pageId)).toHaveLength(0);

    fireEvent.pointerUp(canvas, { clientX: 220, clientY: 300, button: 0, pointerId: 1 });
    const annotations = getAnnotationsFor(pageId);
    expect(annotations).toHaveLength(1);
    expect(annotations[0]!.kind).toBe('highlighter');
    expect((annotations[0] as PenAnnotation).points.length).toBeGreaterThanOrEqual(2);
  });

  it('selects the topmost annotation under the pointer and deletes it via the Delete key', () => {
    const { pageId, canvas } = mountPageCanvas();
    const seeded = seedAnnotation({ kind: 'rect' });
    act(() => addAnnotation(pageId, seeded));
    act(() => setTool('select'));

    const hit = pageToScreen({ x: 150, y: 650 }, DIMS, 0, 1);
    fireEvent.pointerDown(canvas, { clientX: hit.x, clientY: hit.y, button: 0, pointerId: 1 });
    expect(getEditorState().selectedAnnotationId).toBe(seeded.id);

    fireEvent.keyDown(window, { key: 'Delete' });
    expect(getAnnotationsFor(pageId)).toHaveLength(0);
    expect(getEditorState().selectedAnnotationId).toBeNull();
  });

  it('moves a selected annotation by drag and records exactly one undo entry', () => {
    const { pageId, canvas } = mountPageCanvas();
    const seeded = seedAnnotation({ kind: 'rect' });
    act(() => addAnnotation(pageId, seeded));
    act(() => setTool('select'));

    const from = pageToScreen({ x: 150, y: 650 }, DIMS, 0, 1);
    const to = pageToScreen({ x: 250, y: 700 }, DIMS, 0, 1);
    drag(canvas, { clientX: from.x, clientY: from.y }, { clientX: to.x, clientY: to.y });

    const annotations = getAnnotationsFor(pageId);
    expect(annotations[0]!.x).toBeCloseTo(200, 5);
    expect(annotations[0]!.y).toBeCloseTo(650, 5);
    // The whole drag collapses into a single history entry on top of the seed.
    act(() => undo());
    expect(getAnnotationsFor(pageId)[0]!.x).toBeCloseTo(100, 5);
    expect(getEditorState().canUndo).toBe(true); // seed entry remains
    act(() => undo());
    expect(getAnnotationsFor(pageId)).toHaveLength(0);
    expect(getEditorState().canUndo).toBe(false);
  });

  it('commits redaction drags as kind "redact"', () => {
    const { pageId, canvas } = mountPageCanvas();
    act(() => setTool('redact'));

    drag(canvas, { clientX: 50, clientY: 100 }, { clientX: 250, clientY: 300 });

    const annotations = getAnnotationsFor(pageId);
    expect(annotations).toHaveLength(1);
    expect(annotations[0]!.kind).toBe('redact');
    expect(annotations[0]!.width).toBeCloseTo(200, 5);
    expect(annotations[0]!.height).toBeCloseTo(200, 5);
  });

  it('adds nothing when the select tool clicks the canvas', () => {
    const { pageId, canvas } = mountPageCanvas();
    act(() => setTool('select'));

    drag(canvas, { clientX: 300, clientY: 300 }, { clientX: 320, clientY: 320 });

    expect(getAnnotationsFor(pageId)).toHaveLength(0);
    expect(getEditorState().selectedAnnotationId).toBeNull();
  });

  it('commits a default 120x28 text box at the click point', () => {
    const { pageId, canvas } = mountPageCanvas();
    act(() => setTool('text'));

    drag(canvas, { clientX: 40, clientY: 500 }, { clientX: 40, clientY: 500 });

    const annotations = getAnnotationsFor(pageId);
    expect(annotations).toHaveLength(1);
    expect(annotations[0]!.kind).toBe('text');
    const expected = screenToPage({ x: 40, y: 500 }, DIMS, 0, 1);
    expect(annotations[0]!.x).toBeCloseTo(expected.x, 5);
    expect(annotations[0]!.y).toBeCloseTo(expected.y, 5);
    expect(annotations[0]!.width).toBe(120);
    expect(annotations[0]!.height).toBe(28);
  });

  it('creates stamps and links with their default contents and sizes', () => {
    const { pageId, canvas } = mountPageCanvas();

    act(() => setTool('stamp'));
    drag(canvas, { clientX: 100, clientY: 300 }, { clientX: 100, clientY: 300 });

    act(() => setTool('link'));
    drag(canvas, { clientX: 100, clientY: 400 }, { clientX: 100, clientY: 400 });

    const annotations = getAnnotationsFor(pageId);
    expect(annotations).toHaveLength(2);
    const stamp = annotations[0] as TextAnnotation;
    expect(stamp.kind).toBe('stamp');
    expect(stamp.text).toBe('APPROVED');
    expect(stamp.width).toBe(90);
    expect(stamp.height).toBe(22);
    const link = annotations[1] as LinkAnnotation;
    expect(link.kind).toBe('link');
    expect(link.url).toBe('https://');
    expect(link.width).toBe(120);
    expect(link.height).toBe(16);
  });

  it('refuses an invisible signature and explains what to do first', () => {
    const { pageId, canvas } = mountPageCanvas();
    window.localStorage.removeItem('solveran-last-signature');
    act(() => setTool('signature'));

    drag(canvas, { clientX: 100, clientY: 100 }, { clientX: 100, clientY: 100 });

    // A signature with no image renders nothing, so it must not be committed.
    expect(getAnnotationsFor(pageId)).toHaveLength(0);
    expect(getEditorState().error).toMatch(/signature/i);
  });

  it('places a signature once one is saved', () => {
    const { pageId, canvas } = mountPageCanvas();
    window.localStorage.setItem('solveran-last-signature', 'data:image/png;base64,AAAA');
    act(() => setTool('signature'));

    drag(canvas, { clientX: 100, clientY: 100 }, { clientX: 100, clientY: 100 });

    const annotations = getAnnotationsFor(pageId);
    expect(annotations).toHaveLength(1);
    expect(annotations[0]!.kind).toBe('signature');
    expect(annotations[0]!.width).toBe(150);
    expect(annotations[0]!.height).toBe(60);
    expect((annotations[0] as ImageAnnotation).dataUrl).toContain('data:image/png');
  });

  it('maps pointer coordinates through the active zoom factor', () => {
    const { pageId, canvas } = mountPageCanvas();
    act(() => setZoom(2));
    act(() => setTool('whiteout'));

    drag(canvas, { clientX: 200, clientY: 400 }, { clientX: 400, clientY: 600 });

    const expected = normalizeRect(
      screenToPage({ x: 200, y: 400 }, DIMS, 0, 2),
      screenToPage({ x: 400, y: 600 }, DIMS, 0, 2),
    );
    const annotations = getAnnotationsFor(pageId);
    expect(annotations).toHaveLength(1);
    expect(annotations[0]!.x).toBeCloseTo(expected.x, 5);
    expect(annotations[0]!.y).toBeCloseTo(expected.y, 5);
    expect(annotations[0]!.width).toBeCloseTo(expected.width, 5);
    expect(annotations[0]!.height).toBeCloseTo(expected.height, 5);
  });

  it('fits rotated page width cleanly without re-render loops when Fit width is requested', async () => {
    render(<CanvasStage />);
    const stage = screen.getByTestId('canvas-stage');
    Object.defineProperty(stage, 'clientWidth', { value: 632, configurable: true });
    // Let dimsByPageId resolve from getDocumentInfo
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 120));
    });
    const pageId = getEditorState().document!.pages[0]!.id;
    act(() => rotatePage(pageId, 90));
    act(() => requestFitWidth());
    // Rotated A4 width is ~841.89pt; available width is 632 - 32 = 600px -> ~0.71 zoom
    expect(getEditorState().zoom).toBeCloseTo(600 / 841.89, 1);
  });
});

/** Test-local mirror of the component's bbox derivation (asserts honesty). */
function boundingRectOf(points: Array<{ x: number; y: number }>) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY };
}
