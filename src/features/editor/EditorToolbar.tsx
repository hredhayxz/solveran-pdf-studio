import { useEffect, useRef } from 'react';
import { Icon } from '../../components/icons';
import type { IconName } from '../../components/icons';
import {
  getEditorState,
  getSourceBytesFor,
  loadDocument,
  redo,
  removeAnnotation,
  requestFitWidth,
  setError,
  getSourcePassword,
  setExporting,
  setTool,
  setZoom,
  undo,
  useEditor,
} from './store';
import { downloadBytes, exportPdf } from './exportService';
import { downloadZip, exportPagesAsImages } from '../../lib/convert/imageExportService';
import { downloadText, recognizePdf } from '../../lib/ocr/ocrService';
import type { ToolId } from './types';

/**
 * Horizontal M3 tool rail: annotation tool pickers, undo/redo, zoom group,
 * and the primary Export action. Keyboard shortcuts (undo/redo/export) are
 * bound at window level and skipped while typing in form fields.
 */

interface ToolDef {
  id: ToolId;
  label: string;
  icon: IconName;
}

const TOOLS: readonly ToolDef[] = [
  { id: 'select', label: 'Select', icon: 'check' },
  { id: 'text', label: 'Add text', icon: 'edit' },
  { id: 'whiteout', label: 'Whiteout', icon: 'code' },
  { id: 'pen', label: 'Draw', icon: 'draw' },
  { id: 'highlighter', label: 'Highlight', icon: 'draw' },
  { id: 'rect', label: 'Rectangle', icon: 'form' },
  { id: 'ellipse', label: 'Ellipse', icon: 'form' },
  { id: 'arrow', label: 'Arrow', icon: 'link' },
  { id: 'line', label: 'Line', icon: 'link' },
  { id: 'redact', label: 'Redact', icon: 'redact' },
  { id: 'signature', label: 'Signature', icon: 'signature' },
  { id: 'stamp', label: 'Stamp', icon: 'bolt' },
  { id: 'image', label: 'Insert image', icon: 'image' },
  { id: 'comment', label: 'Comment', icon: 'keyboard' },
  { id: 'link', label: 'Add link', icon: 'link' },
  { id: 'form-text', label: 'Text field', icon: 'form' },
  { id: 'form-check', label: 'Checkbox', icon: 'check' },
] as const;

const ZOOM_STEP = 0.25;

/** `-edited` download name for the current document ('report.pdf' → 'report-edited.pdf'). */
function editedFilename(name: string): string {
  const stem = name.replace(/\.pdf$/i, '');
  return `${stem || 'document'}-edited.pdf`;
}

/**
 * Shared export flow for the toolbar button and the ctrl/cmd+S shortcut.
 * Failures land in the store's error slot so the app shell can surface them.
 */
export async function exportActiveDocument(): Promise<void> {
  const current = getEditorState();
  const document = current.document;
  if (!document) {
    setError('Open a document before exporting.');
    return;
  }
  if (current.isExporting) return; // re-entry guard
  setExporting(true);
  try {
    const result = await exportPdf();
    downloadBytes(result.bytes, editedFilename(document.name));
  } catch (error) {
    setError(error instanceof Error ? error.message : 'Could not export this PDF.');
  } finally {
    setExporting(false);
  }
}

async function exportImagesAction(): Promise<void> {
  const state = getEditorState();
  const document = state.document;
  if (!document) {
    setError('Open a document before exporting images.');
    return;
  }
  if (state.isExporting) return;
  setExporting(true);
  try {
    // Multi-document + rotation aware: resolve every editor page through
    // its source (blank pages are skipped and reported).
    const requests = document.pages.map((page) => {
      const source = getSourceBytesFor(page.source);
      return {
        bytes: (source?.bytes ?? new Uint8Array(0)) as Uint8Array,
        pageNumber: (source?.pageIndex ?? 0) + 1,
        rotation: page.rotation,
      };
    });
    const result = await exportPagesAsImages(requests, {
      format: 'png',
      scale: 2,
      ...(getSourcePassword() !== null ? { password: getSourcePassword()! } : {}),
    });
    downloadZip(result.zip, editedFilename(document.name).replace('.pdf', '-images'));
    setError(null);
  } catch (error) {
    setError(error instanceof Error ? error.message : 'Could not export images.');
  } finally {
    setExporting(false);
  }
}

async function ocrPageAction(): Promise<void> {
  const state = getEditorState();
  const document = state.document;
  if (!document) {
    setError('Open a document before running OCR.');
    return;
  }
  if (state.isExporting) return;
  setExporting(true);
  try {
    setError(null);
    // Resolve the CURRENT editor page through its source (reorders,
    // duplicates and inserts all shift list positions).
    const selected =
      document.pages.find((p) => p.id === state.selectedPageId) ?? document.pages[0]!;
    const source = getSourceBytesFor(selected.source);
    if (!source) {
      setError('Blank pages have no text to recognize.');
      return;
    }
    const result = await recognizePdf(source.bytes, {
      pages: [source.pageIndex + 1],
      rotation: selected.rotation,
      ...(getSourcePassword() !== null ? { password: getSourcePassword()! } : {}),
    });
    downloadText(
      result.text,
      editedFilename(document.name).replace('.pdf', `-ocr-page-${selected.source.pageIndex + 1}`),
    );
  } catch (error) {
    setError(error instanceof Error ? error.message : 'Could not run OCR.');
  } finally {
    setExporting(false);
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element.tagName !== 'string') return false;
  const tag = element.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || element.isContentEditable === true;
}

export function EditorToolbar() {
  const state = useEditor();
  const zoomPercent = `${Math.round(state.zoom * 100)}%`;
  const openInputRef = useRef<HTMLInputElement | null>(null);

  const openFile = async (file: File): Promise<void> => {
    try {
      const buffer = await file.arrayBuffer();
      await loadDocument(new Uint8Array(buffer), file.name);
    } catch {
      // loadDocument already surfaced the error in the store.
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (isTypingTarget(event.target)) return;
      if (event.ctrlKey || event.metaKey) {
        const key = event.key.toLowerCase();
        if (key === 'z') {
          event.preventDefault();
          if (event.shiftKey) redo();
          else undo();
        } else if (key === 'y') {
          event.preventDefault();
          redo();
        } else if (key === 's') {
          event.preventDefault();
          void exportActiveDocument();
        } else if (key === 'o') {
          event.preventDefault();
          openInputRef.current?.click();
        }
        return;
      }
      // Delete/Backspace removes the selected annotation.
      if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        state.selectedAnnotationId
      ) {
        const page = state.document?.pages.find((p) =>
          p.annotations.some((a) => a.id === state.selectedAnnotationId),
        );
        if (page) {
          event.preventDefault();
          removeAnnotation(page.id, state.selectedAnnotationId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.selectedAnnotationId, state.document]);

  return (
    <>
    <input
      ref={openInputRef}
      type="file"
      accept="application/pdf,.pdf"
      className="sr-only"
      aria-hidden="true"
      tabIndex={-1}
      data-testid="toolbar-open-input"
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void openFile(file);
      }}
    />
    <div
      role="toolbar"
      aria-label="Editor tools"
      className="flex flex-wrap items-center gap-1 overflow-x-auto border-b border-outline-variant bg-surface-container-low p-2"
    >
      {TOOLS.map((tool) => {
        const active = state.tool === tool.id;
        return (
          <button
            key={tool.id}
            type="button"
            aria-label={tool.label}
            title={tool.label}
            aria-pressed={active}
            onClick={() => setTool(tool.id)}
            className={`m3-state flex min-h-11 w-11 items-center justify-center rounded-full ${
              active ? 'bg-primary text-on-primary' : 'text-on-surface-variant'
            }`}
          >
            <Icon name={tool.icon} size={20} />
          </button>
        );
      })}

      <span className="mx-1 h-6 w-px bg-outline-variant" aria-hidden="true" />

      <button
        type="button"
        aria-label="Undo"
        title="Undo (Ctrl+Z)"
        disabled={!state.canUndo}
        onClick={() => undo()}
        className="m3-state flex min-h-11 w-11 items-center justify-center rounded-full text-on-surface-variant disabled:opacity-40"
      >
        <Icon name="convert" size={20} />
      </button>
      <button
        type="button"
        aria-label="Redo"
        title="Redo (Ctrl+Shift+Z)"
        disabled={!state.canRedo}
        onClick={() => redo()}
        className="m3-state flex min-h-11 w-11 items-center justify-center rounded-full text-on-surface-variant disabled:opacity-40"
      >
        <Icon name="code" size={20} />
      </button>

      <span className="mx-1 h-6 w-px bg-outline-variant" aria-hidden="true" />

      <button
        type="button"
        aria-label="Zoom out"
        title="Zoom out"
        onClick={() => setZoom(state.zoom - ZOOM_STEP)}
        className="m3-state flex min-h-11 w-11 items-center justify-center rounded-full text-on-surface-variant"
      >
        <Icon name="compress" size={20} />
      </button>
      <span
        data-testid="zoom-level"
        aria-live="polite"
        className="min-w-12 text-center text-sm tabular-nums text-on-surface"
      >
        {zoomPercent}
      </span>
      <button
        type="button"
        aria-label="Zoom in"
        title="Zoom in"
        onClick={() => setZoom(state.zoom + ZOOM_STEP)}
        className="m3-state flex min-h-11 w-11 items-center justify-center rounded-full text-on-surface-variant"
      >
        <Icon name="merge" size={20} />
      </button>
      <button
        type="button"
        aria-label="Fit width"
        title="Fit width"
        onClick={() => requestFitWidth()}
        className="m3-state flex min-h-11 w-11 items-center justify-center rounded-full text-on-surface-variant"
      >
        <Icon name="ocr" size={20} />
      </button>

      <span className="mx-1 h-6 w-px bg-outline-variant" aria-hidden="true" />

      <button
        type="button"
        aria-label="Export as images"
        title="Export pages as PNG images (ZIP)"
        onClick={() => void exportImagesAction()}
        className="m3-state ml-auto flex min-h-11 items-center justify-center gap-2 rounded-full border border-outline-variant px-4 text-sm font-medium text-on-surface-variant"
      >
        <Icon name="image" size={18} /> Images
      </button>
      <button
        type="button"
        aria-label="OCR current page"
        title="Recognize text on the current page (downloads TXT)"
        onClick={() => void ocrPageAction()}
        className="m3-state flex min-h-11 items-center justify-center gap-2 rounded-full border border-outline-variant px-4 text-sm font-medium text-on-surface-variant"
      >
        <Icon name="ocr" size={18} /> OCR
      </button>

      <button
        type="button"
        aria-label="Export PDF"
        title="Export PDF (Ctrl+S)"
        onClick={() => void exportActiveDocument()}
        className="m3-state ml-auto flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-on-primary"
      >
        <Icon name="upload" size={18} />
        Export PDF
      </button>
    </div>
    </>
  );
}
