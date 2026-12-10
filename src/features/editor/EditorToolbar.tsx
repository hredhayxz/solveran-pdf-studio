import { useEffect, useRef, useState } from 'react';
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
import { recognizePdf } from '../../lib/ocr/ocrService';
import { addSearchableTextLayer } from '../../lib/ocr/searchableLayer';
import type { ToolId } from './types';
import { FormFieldsDialog } from './FormFieldsDialog';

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

/**
 * Tool rail catalog. Every entry points at its own distinct glyph — no two
 * tools share an icon, and no action button borrows a tool's icon — so the
 * rail is readable at a glance rather than by tooltip.
 */
const TOOLS: readonly ToolDef[] = [
  { id: 'select', label: 'Select', icon: 'tool-select' },
  { id: 'text', label: 'Add text', icon: 'tool-text' },
  { id: 'whiteout', label: 'Whiteout', icon: 'tool-whiteout' },
  { id: 'pen', label: 'Draw', icon: 'tool-pen' },
  { id: 'highlighter', label: 'Highlight', icon: 'tool-highlighter' },
  { id: 'rect', label: 'Rectangle', icon: 'tool-rect' },
  { id: 'ellipse', label: 'Ellipse', icon: 'tool-ellipse' },
  { id: 'arrow', label: 'Arrow', icon: 'tool-arrow' },
  { id: 'line', label: 'Line', icon: 'tool-line' },
  { id: 'redact', label: 'Redact', icon: 'tool-redact' },
  { id: 'signature', label: 'Signature', icon: 'tool-signature' },
  { id: 'stamp', label: 'Stamp', icon: 'tool-stamp' },
  { id: 'image', label: 'Insert image', icon: 'tool-image' },
  { id: 'comment', label: 'Comment', icon: 'tool-comment' },
  { id: 'link', label: 'Add link', icon: 'tool-link' },
  { id: 'form-text', label: 'Text field', icon: 'tool-form-text' },
  { id: 'form-check', label: 'Checkbox', icon: 'tool-form-check' },
  { id: 'form-radio', label: 'Radio group', icon: 'tool-form-radio' },
  { id: 'form-select', label: 'Dropdown', icon: 'tool-form-select' },
] as const;

const ZOOM_STEP = 0.25;

/** What the current tool does, shown next to it. */
const TOOL_HINTS: Partial<Record<ToolId, string>> = {
  text: 'Click text on the page to edit it — or empty space to add a box',
  image: 'Click the page, then choose an image',
  signature: 'Pick a signature, then click where it should go',
  redact: 'Drag over content to remove it permanently',
  whiteout: 'Drag over content to cover it',
  pen: 'Drag to draw',
  highlighter: 'Drag to highlight',
};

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
    // Recognize the CURRENT editor page and write the words back into the
    // page as an invisible text layer, so the download is always a PDF with
    // the user's edits intact — never a TXT.
    const pageIndex = Math.max(
      0,
      document.pages.findIndex((p) => p.id === state.selectedPageId),
    );
    const pageNumber = pageIndex + 1;
    // Export first: this is the edited document (annotations, reorder,
    // rotation, redaction) the user sees on screen.
    const exported = await exportPdf();
    // `rotation: 0` renders the exported page un-rotated, matching the page
    // space the searchable layer writes into (export applies /Rotate).
    const result = await recognizePdf(exported.bytes, { pages: [pageNumber], rotation: 0 });
    const bytes = await addSearchableTextLayer(exported.bytes, result.pages, {
      rotation: 0,
      scale: 2,
    });
    downloadBytes(
      bytes,
      editedFilename(document.name).replace(/\.pdf$/, `-ocr-page-${pageNumber}.pdf`),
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
  const [formsOpen, setFormsOpen] = useState(false);
  const formFieldCount = new Set(state.formFields.map((field) => field.name)).size;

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
      className="flex flex-col gap-1 border-b border-outline-variant bg-surface-container-low p-2 lg:flex-row lg:items-center"
    >
      {/* Tool + history + zoom strip. It scrolls sideways instead of wrapping:
          on a phone the rail used to stack into four rows and eat ~40% of the
          viewport, leaving almost no canvas. `min-w-0` lets the strip shrink
          below its content so the overflow actually engages. */}
      <div className="flex min-w-0 items-center gap-1 overflow-x-auto pb-0.5 lg:flex-1 lg:pb-0">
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
            className={`m3-state flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full ${
              active ? 'bg-primary text-on-primary' : 'text-on-surface-variant'
            }`}
          >
            <Icon name={tool.icon} size={20} />
          </button>
        );
      })}

      <span className="mx-1 h-6 w-px shrink-0 bg-outline-variant" aria-hidden="true" />

      {/* One line that says what the active tool will do, so a click never
          feels like a no-op. */}
      {TOOL_HINTS[state.tool] && (
        <p
          data-testid="tool-hint"
          className="shrink-0 whitespace-nowrap px-2 text-xs text-on-surface-variant"
        >
          {TOOL_HINTS[state.tool]}
        </p>
      )}

      <button
        type="button"
        aria-label="Undo"
        title="Undo (Ctrl+Z)"
        disabled={!state.canUndo}
        onClick={() => undo()}
        className="m3-state flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full text-on-surface-variant disabled:opacity-40"
      >
        <Icon name="undo" size={20} />
      </button>
      <button
        type="button"
        aria-label="Redo"
        title="Redo (Ctrl+Shift+Z)"
        disabled={!state.canRedo}
        onClick={() => redo()}
        className="m3-state flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full text-on-surface-variant disabled:opacity-40"
      >
        <Icon name="redo" size={20} />
      </button>

      <span className="mx-1 h-6 w-px shrink-0 bg-outline-variant" aria-hidden="true" />

      <button
        type="button"
        aria-label="Zoom out"
        title="Zoom out"
        onClick={() => setZoom(state.zoom - ZOOM_STEP)}
        className="m3-state flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full text-on-surface-variant"
      >
        <Icon name="zoom-out" size={20} />
      </button>
      <span
        data-testid="zoom-level"
        aria-live="polite"
        className="min-w-12 shrink-0 text-center text-sm tabular-nums text-on-surface"
      >
        {zoomPercent}
      </span>
      <button
        type="button"
        aria-label="Zoom in"
        title="Zoom in"
        onClick={() => setZoom(state.zoom + ZOOM_STEP)}
        className="m3-state flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full text-on-surface-variant"
      >
        <Icon name="zoom-in" size={20} />
      </button>
      <button
        type="button"
        aria-label="Fit width"
        title="Fit width"
        onClick={() => requestFitWidth()}
        className="m3-state flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full text-on-surface-variant"
      >
        <Icon name="fit-width" size={20} />
      </button>
      </div>

      {/* Actions: their own row on phones, pinned right on laptops and up.
          Only the export group carries `lg:ml-auto` so exactly one auto
          margin drives the split — two of them used to wrap Export PDF onto
          a lonely second row. */}
      <div className="flex shrink-0 items-center gap-1 lg:ml-auto">
      {formFieldCount > 0 && (
        <button
          type="button"
          aria-label={`Form fields (${formFieldCount})`}
          title="Fill the form fields this PDF already has"
          onClick={() => setFormsOpen(true)}
          className="m3-state flex min-h-11 items-center justify-center gap-2 rounded-full border border-outline-variant px-2.5 text-sm font-medium text-on-surface-variant sm:px-4"
        >
          <Icon name="tool-form-text" size={18} /> Forms
          <span className="rounded-full bg-primary-container px-1.5 text-[11px] font-semibold text-on-primary-container">
            {formFieldCount}
          </span>
        </button>
      )}
      <button
        type="button"
        aria-label="Export as images"
        title="Export pages as PNG images (ZIP)"
        onClick={() => void exportImagesAction()}
        className="m3-state flex min-h-11 items-center justify-center gap-2 rounded-full border border-outline-variant px-2.5 text-sm font-medium text-on-surface-variant sm:px-4"
      >
        <Icon name="photo-library" size={18} /> Images
      </button>
      <button
        type="button"
        aria-label="OCR current page"
        title="Make this PDF searchable — downloads a PDF with an invisible text layer"
        onClick={() => void ocrPageAction()}
        className="m3-state flex min-h-11 items-center justify-center gap-2 rounded-full border border-outline-variant px-2.5 text-sm font-medium text-on-surface-variant sm:px-4"
      >
        <Icon name="ocr" size={18} /> OCR
      </button>

      <button
        type="button"
        aria-label="Export PDF"
        title="Export PDF (Ctrl+S)"
        onClick={() => void exportActiveDocument()}
        className="m3-state flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-2.5 text-sm font-medium text-on-primary sm:px-4 lg:flex-none"
      >
        <Icon name="download" size={18} />
        Export PDF
      </button>
      </div>
    </div>
    {formsOpen && <FormFieldsDialog onClose={() => setFormsOpen(false)} />}
    </>
  );
}
