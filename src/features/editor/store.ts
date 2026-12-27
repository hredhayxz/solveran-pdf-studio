import { useSyncExternalStore } from 'react';
import { getDocumentInfo } from '../../lib/pdf/pdfDocumentService';
import { readPdfFormFields } from './pdfFormFields';
import type { PdfFormField } from './pdfFormFields';
import { PdfPasswordError, PdfParseError } from '../../lib/pdf/types';
import {
  nextAnnotationId,
  nextPageId,
  normalizeRotation,
} from './types';
import type {
  Annotation,
  EditorDocument,
  EditorPage,
  ToolId,
} from './types';

/**
 * Editor store: document state, per-page annotations, selection, zoom, and
 * a snapshot-based undo/redo history (structured clones of the page list,
 * capped at 100 entries — comfortably covers the spec's 20+ operation
 * sequences). External-store pattern, same as the theme controller.
 */

export interface EditorState {
  document: EditorDocument | null;
  tool: ToolId;
  selectedPageId: string | null;
  selectedAnnotationId: string | null;
  /** Canvas zoom as a fraction (0.25–4). */
  zoom: number;
  /** Incremented to request a fit-width pass in the canvas stage. */
  fitToken: number;
  canUndo: boolean;
  canRedo: boolean;
  isExporting: boolean;
  /** Last load/export error, surfaced by the UI as an M3 snackbar-ish bar. */
  error: string | null;
  /** Form fields the source document already had, in document order. */
  formFields: PdfFormField[];
  /** Edited values keyed by field name (string for text/choice/radio). */
  formValues: Record<string, string | boolean>;
  /** Flatten every form field when exporting. */
  flattenForm: boolean;
}

let state: EditorState = {
  document: null,
  tool: 'select',
  selectedPageId: null,
  selectedAnnotationId: null,
  zoom: 1,
  fitToken: 0,
  canUndo: false,
  canRedo: false,
  isExporting: false,
  error: null,
  formFields: [],
  formValues: {},
  flattenForm: false,
};

const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function setState(patch: Partial<EditorState>): void {
  state = { ...state, ...patch };
  emit();
}

export function getEditorState(): EditorState {
  return state;
}

export function subscribeToEditor(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useEditor(): EditorState {
  return useSyncExternalStore(subscribeToEditor, getEditorState, getEditorState);
}

/* ------------------------------------------------------------------ */
/* Undo/redo history                                                   */
/* ------------------------------------------------------------------ */

const HISTORY_LIMIT = 100;
let undoStack: EditorPage[][] = [];
let redoStack: EditorPage[][] = [];

function cloneAnnotation(annotation: Annotation): Annotation {
  const base = {
    ...annotation,
    style: annotation.style ? { ...annotation.style } : undefined,
  };
  if (base.kind === 'pen' || base.kind === 'highlighter') {
    return { ...base, points: base.points.map((p) => ({ ...p })) };
  }
  if (base.kind === 'line' || base.kind === 'arrow') {
    return {
      ...base,
      ...(base.start ? { start: { ...base.start } } : {}),
      ...(base.end ? { end: { ...base.end } } : {}),
    };
  }
  if (base.kind === 'form-radio' || base.kind === 'form-select') {
    return {
      ...base,
      ...(base.options ? { options: [...base.options] } : {}),
    };
  }
  return base;
}

function snapshotPages(): EditorPage[] {
  return state.document
    ? state.document.pages.map((page) => ({
        ...page,
        annotations: page.annotations.map(cloneAnnotation),
      }))
    : [];
}

function recordHistory(): void {
  if (!state.document) return;
  undoStack.push(snapshotPages());
  if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
  redoStack = [];
}

function commitPages(pages: EditorPage[], patch: Partial<EditorState> = {}): void {
  if (!state.document) return;
  setState({
    ...patch,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    document: {
      ...state.document,
      pages,
      pageCount: pages.length,
    },
  });
}

function restorePages(pages: EditorPage[]): void {
  if (!state.document) return;
  const validSelection = pages.some((page) => page.id === state.selectedPageId)
    ? state.selectedPageId
    : (pages[0]?.id ?? null);
  commitPages(pages, { selectedPageId: validSelection, selectedAnnotationId: null });
}

export function undo(): void {
  if (!state.document || undoStack.length === 0) return;
  redoStack.push(snapshotPages());
  restorePages(undoStack.pop()!);
}

export function redo(): void {
  if (!state.document || redoStack.length === 0) return;
  undoStack.push(snapshotPages());
  restorePages(redoStack.pop()!);
}

/* ------------------------------------------------------------------ */
/* Document lifecycle                                                  */
/* ------------------------------------------------------------------ */

let sourcePassword: string | null = null;

/** Password used to open the (possibly encrypted) primary document. */
export function getSourcePassword(): string | null {
  return sourcePassword;
}

let loadSequence = 0;
/** Document identity, so caches keyed by page do not leak across files. */
let documentSequence = 0;

export async function loadDocument(
  bytes: Uint8Array,
  name: string,
  password?: string,
): Promise<void> {
  const sequence = ++loadSequence;
  try {
    const info = await getDocumentInfo(bytes, password);
    // A stale load (user opened another file meanwhile) must not win.
    if (sequence !== loadSequence) return;
    const wasEncrypted = await import('../../lib/pdf/pdfSecurityService')
      .then((security) => security.isEncrypted(bytes))
      .catch(() => false);
    // Existing AcroForm fields become editable state; a document with none
    // simply carries an empty list.
    const formFields = await readPdfFormFields(bytes, password).catch(() => []);
    const formValues: Record<string, string | boolean> = {};
    for (const field of formFields) {
      if (field.type === 'signature') continue;
      if (field.type === 'checkbox') {
        formValues[field.name] = field.checked;
      } else if (field.value) {
        formValues[field.name] = field.value;
      }
    }
    sourcePassword = password ?? null;
  void sourcePassword;
    const pages: EditorPage[] = Array.from({ length: info.pageCount }, (_, index) => ({
      id: nextPageId(),
      source: { kind: 'primary', pageIndex: index },
      rotation: normalizeRotation(info.pageSizes[index]?.rotation ?? 0),
      annotations: [],
    }));
    undoStack = [];
    redoStack = [];
    insertedSources = [];
    state = {
      ...state,
      document: {
        id: ++documentSequence,
        name,
        bytes,
        pageCount: info.pageCount,
        pages,
        wasEncrypted,
      },
      tool: 'select',
      selectedPageId: pages[0]?.id ?? null,
      selectedAnnotationId: null,
      zoom: 1,
      fitToken: 0,
      canUndo: false,
      canRedo: false,
      error: null,
      formFields,
      formValues,
      flattenForm: false,
    };
    emit();
  } catch (error) {
    if (error instanceof PdfPasswordError) {
      setState({ error: password ? 'Incorrect password — please try again.' : 'This PDF is password-protected. Enter its password to open it.' });
    } else if (error instanceof PdfParseError) {
      setState({ error: error.message });
    } else {
      setState({ error: 'Could not open this PDF.' });
    }
    throw error;
  }
}

export function closeDocument(): void {
  sourcePassword = null;
  undoStack = [];
  redoStack = [];
  state = {
    ...state,
    document: null,
    selectedPageId: null,
    selectedAnnotationId: null,
    canUndo: false,
    canRedo: false,
    error: null,
    formFields: [],
    formValues: {},
    flattenForm: false,
  };
  emit();
}

export function setError(message: string | null): void {
  setState({ error: message });
}

/* ------------------------------------------------------------------ */
/* Tool + selection                                                    */
/* ------------------------------------------------------------------ */

export function setTool(tool: ToolId): void {
  setState({ tool, selectedAnnotationId: null });
}

export function selectPage(pageId: string): void {
  setState({ selectedPageId: pageId, selectedAnnotationId: null });
}

export function selectAnnotation(annotationId: string | null): void {
  setState({ selectedAnnotationId: annotationId });
}

export function setZoom(zoom: number): void {
  const clamped = Math.min(4, Math.max(0.25, Math.round(zoom * 100) / 100));
  if (clamped === state.zoom) return;
  setState({ zoom: clamped });
}

/** Bump to request a fit-to-container-width pass from the canvas stage. */
export function requestFitWidth(): void {
  setState({ fitToken: state.fitToken + 1 });
}

export function setExporting(isExporting: boolean): void {
  setState({ isExporting });
}

/* ------------------------------------------------------------------ */
/* Existing form fields                                                */
/* ------------------------------------------------------------------ */

export function setFormValue(name: string, value: string | boolean): void {
  if (!state.formFields.some((field) => field.name === name)) return;
  setState({ formValues: { ...state.formValues, [name]: value } });
}

export function setFlattenForm(flatten: boolean): void {
  setState({ flattenForm: flatten });
}

/* ------------------------------------------------------------------ */
/* Annotations                                                         */
/* ------------------------------------------------------------------ */

export function addAnnotation(pageId: string, annotation: Annotation): void {
  if (!state.document) return;
  recordHistory();
  const pages = state.document.pages.map((page) =>
    page.id === pageId
      ? { ...page, annotations: [...page.annotations, annotation] }
      : page,
  );
  commitPages(pages, { selectedAnnotationId: annotation.id });
}

/**
 * Add several annotations to one page as a SINGLE undo step. Editing existing
 * PDF text needs a whiteout plus the replacement text to move together —
 * undoing half of that pair would leave a blank hole in the page.
 */
export function addAnnotations(pageId: string, annotations: Annotation[]): void {
  if (!state.document || annotations.length === 0) return;
  recordHistory();
  const pages = state.document.pages.map((page) =>
    page.id === pageId
      ? { ...page, annotations: [...page.annotations, ...annotations] }
      : page,
  );
  commitPages(pages, { selectedAnnotationId: annotations[annotations.length - 1]!.id });
}

export function updateAnnotation(pageId: string, annotationId: string, patch: Partial<Annotation>): void {
  if (!state.document) return;
  recordHistory();
  applyAnnotationUpdate(pageId, annotationId, patch);
  setState({ canUndo: undoStack.length > 0, canRedo: redoStack.length > 0 });
}

/** Live keystroke updates: mutate without flooding the undo history. */
export function updateAnnotationLive(pageId: string, annotationId: string, patch: Partial<Annotation>): void {
  if (!state.document) return;
  applyAnnotationUpdate(pageId, annotationId, patch);
}

let pendingEditSnapshot: EditorPage[] | null = null;

/** Inspector focus: remember the pre-edit state for ONE undo entry. */
export function beginAnnotationEdit(): void {
  pendingEditSnapshot = state.document ? snapshotPages() : null;
}

/** Inspector blur: push the pre-edit snapshot (final value already applied). */
export function endAnnotationEdit(): void {
  if (pendingEditSnapshot && undoStack[undoStack.length - 1] !== pendingEditSnapshot) {
    undoStack.push(pendingEditSnapshot);
    if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
    redoStack = [];
    setState({ canUndo: true, canRedo: false });
  }
  pendingEditSnapshot = null;
}

/** In-place update without a history entry (live drag previews). */
function applyAnnotationUpdate(pageId: string, annotationId: string, patch: Partial<Annotation>): void {
  if (!state.document) return;
  const pages = state.document.pages.map((page) =>
    page.id === pageId
      ? {
          ...page,
          annotations: page.annotations.map((annotation) =>
            annotation.id === annotationId
              ? ({ ...annotation, ...patch } as Annotation)
              : annotation,
          ),
        }
      : page,
  );
  // useSyncExternalStore compares snapshots with Object.is. Mutating
  // `state.document.pages` and emitting left every subscriber holding the old
  // root object, so React never re-rendered — live inspector edits (text,
  // colour, opacity, link URL, field values) silently did nothing.
  state = { ...state, document: { ...state.document, pages } };
  emit();
}

export function removeAnnotation(pageId: string, annotationId: string): void {
  if (!state.document) return;
  recordHistory();
  const pages = state.document.pages.map((page) =>
    page.id === pageId
      ? { ...page, annotations: page.annotations.filter((a) => a.id !== annotationId) }
      : page,
  );
  commitPages(
    pages,
    state.selectedAnnotationId === annotationId ? { selectedAnnotationId: null } : {},
  );
}

export function getAnnotationsFor(pageId: string): Annotation[] {
  return state.document?.pages.find((page) => page.id === pageId)?.annotations ?? [];
}

/* ------------------------------------------------------------------ */
/* Page operations                                                     */
/* ------------------------------------------------------------------ */

export function rotatePage(pageId: string, delta: 90 | -90 | 180 | 270): void {
  if (!state.document) return;
  recordHistory();
  const pages = state.document.pages.map((page) =>
    page.id === pageId
      ? { ...page, rotation: normalizeRotation(page.rotation + delta) }
      : page,
  );
  commitPages(pages);
}

export function rotateAllPages(delta: 90 | -90 | 180 | 270): void {
  if (!state.document) return;
  recordHistory();
  const pages = state.document.pages.map((page) => ({
    ...page,
    rotation: normalizeRotation(page.rotation + delta),
  }));
  commitPages(pages);
}

export function deletePage(pageId: string): void {
  if (!state.document) return;
  if (state.document.pages.length === 1) {
    setState({ error: 'Cannot delete the last remaining page.' });
    return;
  }
  recordHistory();
  const index = state.document.pages.findIndex((page) => page.id === pageId);
  const pages = state.document.pages.filter((page) => page.id !== pageId);
  const nextSelection = pages[Math.min(index, pages.length - 1)]?.id ?? null;
  commitPages(pages, { selectedPageId: nextSelection, selectedAnnotationId: null });
}

export function duplicatePage(pageId: string): void {
  if (!state.document) return;
  const index = state.document.pages.findIndex((page) => page.id === pageId);
  if (index === -1) return;
  recordHistory();
  const source = state.document.pages[index]!;
  const copy: EditorPage = {
    ...source,
    id: nextPageId(),
    // Fresh ids + deep-cloned style/points: a derived id collides when the same
    // page is duplicated twice, and selection/delete are keyed by annotation id.
    annotations: source.annotations.map((annotation) => ({
      ...cloneAnnotation(annotation),
      id: nextAnnotationId(),
    })),
  };
  const pages = [...state.document.pages];
  pages.splice(index + 1, 0, copy);
  commitPages(pages, { selectedPageId: copy.id });
}

export function insertBlankPage(afterPageId: string | null): void {
  if (!state.document) return;
  recordHistory();
  const index = afterPageId
    ? state.document.pages.findIndex((page) => page.id === afterPageId) + 1
    : state.document.pages.length;
  const blank: EditorPage = {
    id: nextPageId(),
    source: { kind: 'blank', pageIndex: 0 },
    rotation: 0,
    annotations: [],
  };
  const pages = [...state.document.pages];
  pages.splice(Math.min(index, pages.length), 0, blank);
  commitPages(pages, { selectedPageId: blank.id });
}

export function movePage(fromIndex: number, toIndex: number): void {
  if (!state.document) return;
  const count = state.document.pages.length;
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= count ||
    toIndex >= count
  ) {
    return;
  }
  recordHistory();
  const pages = [...state.document.pages];
  const [moved] = pages.splice(fromIndex, 1);
  pages.splice(toIndex, 0, moved!);
  commitPages(pages);
}

/** Append every page of `bytes` after `afterPageId` (null = end). */
export async function insertPagesFromFile(
  bytes: Uint8Array,
  afterPageId: string | null,
): Promise<void> {
  if (!state.document) return;
  const info = await getDocumentInfo(bytes).catch(() => null);
  if (!info) {
    setState({ error: 'That file is not a readable PDF.' });
    return;
  }
  // The document may have been closed while the parse was in flight.
  if (!state.document) return;
  recordHistory();
  const docIndex = insertedSources.length;
  insertedSources.push(bytes);
  const imported: EditorPage[] = Array.from({ length: info.pageCount }, (_, pageIndex) => ({
    id: nextPageId(),
    source: { kind: 'inserted', pageIndex, docIndex },
    rotation: normalizeRotation(info.pageSizes[pageIndex]?.rotation ?? 0),
    annotations: [],
  }));
  const insertAt = afterPageId
    ? state.document.pages.findIndex((page) => page.id === afterPageId) + 1
    : state.document.pages.length;
  const pages = [...state.document.pages];
  pages.splice(Math.min(insertAt, pages.length), 0, ...imported);
  commitPages(pages, { selectedPageId: imported[0]?.id ?? null });
}

/* ------------------------------------------------------------------ */
/* Inserted source documents (insert-pages-from-file)                  */
/* ------------------------------------------------------------------ */

let insertedSources: Uint8Array[] = [];

/**
 * Resolve the source bytes for a page reference. Export and rendering use
 * this to locate the actual PDF page behind an editor page.
 */
export function getSourceBytesFor(
  source: EditorPage['source'],
): { bytes: Uint8Array; pageIndex: number } | null {
  if (!state.document) return null;
  if (source.kind === 'blank') return null;
  if (source.kind === 'primary') {
    return { bytes: state.document.bytes, pageIndex: source.pageIndex };
  }
  const doc = insertedSources[source.docIndex ?? -1];
  if (!doc) return null;
  return { bytes: doc, pageIndex: source.pageIndex };
}

/** Test hook: reset all module state between suites. */
export function resetEditorStore(): void {
  undoStack = [];
  redoStack = [];
  insertedSources = [];
  state = {
    document: null,
    tool: 'select',
    selectedPageId: null,
    selectedAnnotationId: null,
    zoom: 1,
    fitToken: 0,
    canUndo: false,
    canRedo: false,
    isExporting: false,
    error: null,
    formFields: [],
    formValues: {},
    flattenForm: false,
  };
  emit();
}
