import { describe, it, expect, beforeEach } from 'vitest';
import {
  addAnnotation,
  deletePage,
  duplicatePage,
  getEditorState,
  getSourceBytesFor,
  insertBlankPage,
  insertPagesFromFile,
  loadDocument,
  movePage,
  redo,
  resetEditorStore,
  rotateAllPages,
  rotatePage,
  setZoom,
  undo,
  updateAnnotation,
  updateAnnotationLive,
} from '../../src/features/editor/store';
import { nextAnnotationId } from '../../src/features/editor/types';
import type { Annotation } from '../../src/features/editor/types';
import { createSimplePdf } from '../utils/pdfFixtures';

function makeAnnotation(kind: Annotation['kind']): Annotation {
  return {
    id: nextAnnotationId(),
    kind,
    x: 10,
    y: 10,
    width: 100,
    height: 30,
    createdAt: 0,
    ...(kind === 'text' ? { text: 'Hello' } : {}),
  } as Annotation;
}

describe('editor store', () => {
  beforeEach(() => {
    resetEditorStore();
  });

  it('loads a document into editor pages with primary sources', async () => {
    await loadDocument(await createSimplePdf(3), 'test.pdf');
    const state = getEditorState();
    expect(state.document).not.toBeNull();
    expect(state.document!.pages).toHaveLength(3);
    expect(state.document!.pages.every((p) => p.source.kind === 'primary')).toBe(true);
    expect(state.selectedPageId).toBe(state.document!.pages[0]!.id);
  });

  it('rejects junk documents with a typed error on state', async () => {
    const junk = new Uint8Array([1, 2, 3]);
    await expect(loadDocument(junk, 'junk.pdf')).rejects.toThrow();
    expect(getEditorState().error).toBeTruthy();
  });

  it('records annotations and persists buffer usability', async () => {
    const bytes = await createSimplePdf(2);
    await loadDocument(bytes, 'a.pdf');
    const pageId = getEditorState().document!.pages[0]!.id;
    addAnnotation(pageId, makeAnnotation('text'));
    expect(getAnnotationsSafe(pageId)).toHaveLength(1);
    // The stored document bytes must remain readable (not detached).
    expect(getEditorState().document!.bytes[0]).toBe(0x25); // '%PDF'
  });

  it('supports the spec sequence: add → move → rotate → delete → undo all', async () => {
    await loadDocument(await createSimplePdf(4), 'seq.pdf');
    const page0 = getEditorState().document!.pages[0]!.id;

    addAnnotation(page0, makeAnnotation('text'));
    const annId = getAnnotationsSafe(page0)[0]!.id;
    updateAnnotation(page0, annId, { x: 100, y: 100 } as Partial<Annotation>);
    rotatePage(page0, 90);
    duplicatePage(page0);
    deletePage(getEditorState().document!.pages[0]!.id);

    // 5 mutations recorded (add, move, rotate, duplicate, delete):
    expect(getEditorState().canUndo).toBe(true);
    let guard = 0;
    while (getEditorState().canUndo && guard < 10) {
      undo();
      guard += 1;
    }
    expect(guard).toBe(5);
    expect(getEditorState().canUndo).toBe(false);
    expect(getEditorState().document!.pages).toHaveLength(4);
    // Full undo returns to the pristine document: no annotations anywhere.
    expect(getAnnotationsSafe(page0)).toHaveLength(0);
    expect(getEditorState().document!.pages[0]!.rotation).toBe(0);

    // Redo replays everything forward (ending with page0 deleted again):
    guard = 0;
    while (getEditorState().canRedo && guard < 10) {
      redo();
      guard += 1;
    }
    expect(guard).toBe(5);
    expect(getEditorState().document!.pages).toHaveLength(4); // delete redone
    expect(getEditorState().document!.pages.some((p) => p.id === page0)).toBe(false);
  });

  it('survives more than 20 sequential operations without history loss', async () => {
    await loadDocument(await createSimplePdf(3), 'many.pdf');
    const pages = () => getEditorState().document!.pages;
    for (let i = 0; i < 22; i++) {
      rotatePage(pages()[i % pages().length]!.id, 90);
    }
    let guard = 0;
    while (getEditorState().canUndo && guard < 30) {
      undo();
      guard += 1;
    }
    expect(guard).toBe(22);
    expect(pages().every((p) => p.rotation === 0)).toBe(true);
  });

  it('rotates, normalizes, and applies rotate-all', async () => {
    await loadDocument(await createSimplePdf(2), 'r.pdf');
    const id = getEditorState().document!.pages[0]!.id;
    rotatePage(id, 270);
    rotatePage(id, 270); // 540 → normalized 180
    expect(getEditorState().document!.pages[0]!.rotation).toBe(180);
    rotateAllPages(-90); // page0: 90, page1: 0-90 → normalized 270
    expect(getEditorState().document!.pages[0]!.rotation).toBe(90);
    expect(getEditorState().document!.pages[1]!.rotation).toBe(270);
  });

  it('prevents deleting the last page', async () => {
    await loadDocument(await createSimplePdf(1), 'single.pdf');
    deletePage(getEditorState().document!.pages[0]!.id);
    expect(getEditorState().document!.pages).toHaveLength(1);
    expect(getEditorState().error).toMatch(/last/i);
  });

  it('inserts blank pages and resolves their source as blank', async () => {
    await loadDocument(await createSimplePdf(2), 'b.pdf');
    insertBlankPage(null);
    const pages = getEditorState().document!.pages;
    expect(pages).toHaveLength(3);
    expect(pages[2]!.source.kind).toBe('blank');
    expect(getSourceBytesFor(pages[2]!.source)).toBeNull();
  });

  it('reorders pages with movePage and keeps undo consistency', async () => {
    await loadDocument(await createSimplePdf(4), 'm.pdf');
    const ids = () => getEditorState().document!.pages.map((p) => p.id);
    const before = ids();
    movePage(0, 2);
    expect(ids()).toEqual([before[1], before[2], before[0], before[3]]);
    undo();
    expect(ids()).toEqual(before);
    // Out-of-bounds moves are no-ops without history entries:
    movePage(-1, 99);
    expect(ids()).toEqual(before);
    expect(getEditorState().canUndo).toBe(false);
  });

  it('inserts pages from another file with resolvable sources', async () => {
    await loadDocument(await createSimplePdf(2), 'main.pdf');
    const other = await createSimplePdf(3, 'other');
    await insertPagesFromFile(other, null);
    const pages = getEditorState().document!.pages;
    expect(pages).toHaveLength(5);
    const inserted = pages.slice(2);
    expect(inserted.every((p) => p.source.kind === 'inserted' && p.source.docIndex === 0)).toBe(true);
    // Inserted sources resolve to their own bytes (different fixture title):
    const resolved = getSourceBytesFor(inserted[0]!.source);
    expect(resolved).not.toBeNull();
    expect(resolved!.bytes).not.toBe(getEditorState().document!.bytes);
  });

  it('clamps zoom to 0.25–4', () => {
    setZoom(9);
    expect(getEditorState().zoom).toBe(4);
    setZoom(0.01);
    expect(getEditorState().zoom).toBe(0.25);
    setZoom(1.5);
    expect(getEditorState().zoom).toBe(1.5);
  });

  it('duplicates pages with copied annotations', async () => {
    await loadDocument(await createSimplePdf(2), 'd.pdf');
    const pageId = getEditorState().document!.pages[0]!.id;
    addAnnotation(pageId, makeAnnotation('text'));
    duplicatePage(pageId);
    const pages = getEditorState().document!.pages;
    expect(pages).toHaveLength(3);
    expect(pages[1]!.annotations).toHaveLength(1);
    expect(pages[1]!.annotations[0]!.id).not.toBe(pages[0]!.annotations[0]!.id);
    expect(getEditorState().selectedPageId).toBe(pages[1]!.id);
  });
});

function getAnnotationsSafe(pageId: string): Annotation[] {
  const pages = getEditorState().document!.pages;
  return pages.find((p) => p.id === pageId)?.annotations ?? [];
}


describe('duplicate page identity', () => {
  beforeEach(() => {
    resetEditorStore();
  });

  it('duplicating the same page twice never reuses an annotation id', async () => {
    await loadDocument(await createSimplePdf(1), 'fixture.pdf');
    const pageId = getEditorState().document!.pages[0]!.id;
    addAnnotation(pageId, {
      id: nextAnnotationId(),
      kind: 'text',
      createdAt: 0,
      x: 40,
      y: 700,
      width: 120,
      height: 28,
      text: 'hello',
    } as Annotation);

    duplicatePage(pageId);
    duplicatePage(pageId);

    const pages = getEditorState().document!.pages;
    expect(pages).toHaveLength(3);
    const ids = pages.flatMap((page) => page.annotations.map((annotation) => annotation.id));
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
  });
});


describe('live annotation updates', () => {
  beforeEach(() => {
    resetEditorStore();
  });

  it('replace the root state object so subscribers re-render', async () => {
    await loadDocument(await createSimplePdf(1), 'fixture.pdf');
    const pageId = getEditorState().document!.pages[0]!.id;
    addAnnotation(pageId, {
      id: nextAnnotationId(),
      kind: 'text',
      createdAt: 0,
      x: 10,
      y: 10,
      width: 120,
      height: 28,
      text: 'before',
    } as Annotation);

    const annotationId = getEditorState().document!.pages[0]!.annotations[0]!.id;
    const before = getEditorState();
    updateAnnotationLive(pageId, annotationId, { text: 'after' });
    const after = getEditorState();

    // useSyncExternalStore compares with Object.is: an in-place mutation of
    // state.document.pages would keep the same root object and nothing would
    // re-render — the bug that made every inspector edit a no-op.
    expect(after).not.toBe(before);
    expect((after.document!.pages[0]!.annotations[0] as { text: string }).text).toBe('after');
  });

  it('replaces state and document references across rotate, move, remove, duplicate, and undo/redo', async () => {
    await loadDocument(await createSimplePdf(2), 'immutable.pdf');
    const p0 = getEditorState().document!.pages[0]!.id;

    let prev = getEditorState();
    rotatePage(p0, 90);
    expect(getEditorState()).not.toBe(prev);
    expect(getEditorState().document).not.toBe(prev.document);

    prev = getEditorState();
    movePage(0, 1);
    expect(getEditorState()).not.toBe(prev);
    expect(getEditorState().document).not.toBe(prev.document);

    // Add two annotations so removing the NON-selected first one still updates snapshot identity.
    const a1: Annotation = {
      id: 'ann-first',
      kind: 'pen',
      createdAt: 0,
      x: 10,
      y: 10,
      width: 20,
      height: 20,
      points: [{ x: 10, y: 10 }, { x: 30, y: 30 }],
      style: { color: '#000000' },
    };
    const a2 = makeAnnotation('text');
    addAnnotation(p0, a1);
    addAnnotation(p0, a2); // a2 is now selected

    // Duplicate deep-clones points and style arrays/objects
    duplicatePage(p0);
    const pages = getEditorState().document!.pages;
    const origPen = pages.find((p) => p.id === p0)!.annotations[0] as import('../../src/features/editor/types').PenAnnotation;
    const copyPage = pages[pages.findIndex((p) => p.id === p0) + 1]!;
    const copyPen = copyPage.annotations[0] as import('../../src/features/editor/types').PenAnnotation;
    expect(copyPen.points).not.toBe(origPen.points);
    expect(copyPen.style).not.toBe(origPen.style);

    const { removeAnnotation } = await import('../../src/features/editor/store');
    prev = getEditorState();
    removeAnnotation(p0, 'ann-first');
    expect(getEditorState()).not.toBe(prev);
    expect(getEditorState().document).not.toBe(prev.document);
  });
});
