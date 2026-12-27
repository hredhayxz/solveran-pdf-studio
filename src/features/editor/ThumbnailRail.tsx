import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, ReactNode } from 'react';
import { Icon } from '../../components/icons';
import { loadPdfjs, pdfDocumentOptions } from '../../lib/pdf/pdfDocumentService';
import {
  deletePage,
  duplicatePage,
  getSourceBytesFor,
  getSourcePassword,
  insertBlankPage,
  insertPagesFromFile,
  movePage,
  rotatePage,
  selectPage,
  useEditor,
} from './store';
import { normalizeRotation } from './types';
import type { EditorPage } from './types';

/**
 * Editor thumbnail rail: vertical page list with per-page page ops (rotate,
 * duplicate, delete), drag-and-drop reordering, and document-level inserts
 * (blank page / pages from another PDF). Page previews are placeholder A4
 * cards — actual page rendering lives on the canvas surface, not here.
 *
 * Mobile-first: the rail spans full width inside the page drawer and becomes
 * a fixed-width column (lg:w-64) beside the canvas on large screens.
 */

/**
 * Bytes of a picked file. Uses `file.arrayBuffer()` where available; falls
 * back to FileReader for Blob implementations without it (e.g. jsdom).
 */
async function readFileBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer());
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file.'));
    reader.readAsArrayBuffer(file);
  });
}

/** Live page bitmap preview (no-op under jsdom where 2D canvas is unavailable). */
function PageThumbnailCanvas({ page }: { page: EditorPage }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendered, setRendered] = useState(false);
  const sourceKey = `${page.source.kind}:${page.source.pageIndex}:${page.source.docIndex ?? -1}`;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || page.source.kind === 'blank') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let cancelled = false;
    void (async () => {
      try {
        const resolved = getSourceBytesFor(page.source);
        if (!resolved || cancelled) return;
        const pdfjs = await loadPdfjs();
        if (cancelled) return;
        const task = pdfjs.getDocument(
          pdfDocumentOptions(resolved.bytes, getSourcePassword() ?? undefined),
        );
        try {
          const doc = await task.promise;
          if (cancelled) return;
          const pdfPage = await doc.getPage(resolved.pageIndex + 1);
          const viewport = pdfPage.getViewport({
            scale: 0.35,
            rotation: normalizeRotation(page.rotation),
          });
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          await pdfPage
            .render({ canvas, canvasContext: ctx, viewport } as Parameters<typeof pdfPage.render>[0])
            .promise;
          if (!cancelled) setRendered(true);
        } finally {
          await task.destroy().catch(() => undefined);
        }
      } catch {
        // Degrade gracefully to page-number placeholder.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceKey, page.rotation]);

  if (page.source.kind === 'blank') return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`h-full w-full object-contain transition-opacity duration-150 ${rendered ? 'opacity-100' : 'opacity-0'}`}
    />
  );
}

/** Icon-only per-thumbnail action button (36px touch target, M3 state layer). */
function RailIconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      aria-disabled={disabled}
      className="m3-state flex min-h-9 w-9 shrink-0 items-center justify-center rounded-full disabled:cursor-default disabled:opacity-40"
    >
      {children}
    </button>
  );
}

export function ThumbnailRail({ onClose }: { onClose?: () => void }) {
  const { document, selectedPageId } = useEditor();
  const pages = document?.pages ?? [];

  // HTML5 DnD has no per-drop "source" identity on the drop event, so the
  // dragged page's index is captured in component state on dragStart.
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const clearDrag = (): void => {
    setDraggingIndex(null);
    setDragOverIndex(null);
  };

  const handleDragStart = (event: DragEvent<HTMLLIElement>, index: number): void => {
    setDraggingIndex(index);
    setDragOverIndex(null);
    const transfer = event.dataTransfer;
    if (transfer) {
      transfer.effectAllowed = 'move';
      try {
        transfer.setData('text/plain', String(index));
      } catch {
        // Stubbed DataTransfer implementations (tests) may reject setData.
      }
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    // Reset so picking the same file again still fires change.
    event.target.value = '';
    if (!file) return;
    readFileBytes(file)
      .then((bytes) => insertPagesFromFile(bytes, selectedPageId ?? null))
      .catch(() => {
        // Read failures are environment-level; PDF parse errors surface
        // through state.error from the store itself.
      });
  };

  return (
    <aside
      aria-label="Page thumbnails"
      className="flex h-full w-full shrink-0 flex-col gap-2 bg-surface-container-low p-2 lg:w-64 lg:border-r lg:border-outline-variant"
    >
      {onClose && (
        <div className="flex shrink-0 items-center justify-between px-1">
          <h2 className="text-sm font-medium text-on-surface">Pages</h2>
          <button
            type="button"
            aria-label="Close page panel"
            onClick={onClose}
            className="m3-state flex min-h-10 items-center rounded-full px-3 text-sm font-medium text-on-surface-variant"
          >
            Close
          </button>
        </div>
      )}

      <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
        {pages.map((page, index) => {
          const pageNumber = index + 1;
          const isSelected = page.id === selectedPageId;
          return (
            <li
              key={page.id}
              data-testid="thumbnail"
              data-page-id={page.id}
              data-drag-over={dragOverIndex === index ? 'true' : undefined}
              aria-current={isSelected ? 'true' : undefined}
              draggable
              onDragStart={(event) => handleDragStart(event, index)}
              onDragOver={(event) => {
                event.preventDefault();
                setDragOverIndex(index);
              }}
              onDragLeave={() => setDragOverIndex(null)}
              onDrop={(event) => {
                event.preventDefault();
                if (draggingIndex !== null && draggingIndex !== index) {
                  movePage(draggingIndex, index);
                }
                clearDrag();
              }}
              onDragEnd={clearDrag}
              className={`m3-state flex cursor-grab flex-col gap-1 rounded-md border p-1.5 transition-colors ease-emphasized data-drag-over:border-primary ${
                isSelected
                  ? 'border-primary bg-primary-container text-on-primary-container'
                  : 'border-outline-variant text-on-surface'
              }`}
            >
              {/* Placeholder preview: rendered page bitmaps belong to the
                  canvas, the rail only needs order + annotation state. */}
              <button
                type="button"
                aria-label={`Page ${pageNumber}`}
                onClick={() => selectPage(page.id)}
                className="w-full cursor-pointer"
              >
                <span className="relative flex aspect-[210/297] w-full items-center justify-center overflow-hidden rounded-sm border border-outline-variant bg-surface-container">
                  <PageThumbnailCanvas page={page} />
                  <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-surface/85 px-1.5 py-0.5 text-xs font-medium text-on-surface shadow-sm">
                    {pageNumber}
                  </span>
                  {page.annotations.length > 0 && (
                    <span
                      data-testid="thumbnail-badge"
                      className="absolute right-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-error px-1 text-xs font-medium leading-none text-on-error"
                    >
                      {page.annotations.length}
                    </span>
                  )}
                </span>
              </button>

              <div
                role="group"
                aria-label={`Page ${pageNumber} actions`}
                className="flex items-center justify-center gap-0.5"
              >
                <RailIconButton
                  label={`Move page ${pageNumber} up`}
                  disabled={index === 0}
                  onClick={() => movePage(index, index - 1)}
                >
                  <Icon name="chevron-up" size={18} />
                </RailIconButton>
                <RailIconButton
                  label={`Move page ${pageNumber} down`}
                  disabled={index === pages.length - 1}
                  onClick={() => movePage(index, index + 1)}
                >
                  <Icon name="chevron-down" size={18} />
                </RailIconButton>
                <RailIconButton
                  label={`Rotate page ${pageNumber} left`}
                  onClick={() => rotatePage(page.id, -90)}
                >
                  <Icon name="rotate-left" size={18} />
                </RailIconButton>
                <RailIconButton
                  label={`Rotate page ${pageNumber} right`}
                  onClick={() => rotatePage(page.id, 90)}
                >
                  <Icon name="rotate-right" size={18} />
                </RailIconButton>
                <RailIconButton
                  label={`Duplicate page ${pageNumber}`}
                  onClick={() => duplicatePage(page.id)}
                >
                  <Icon name="duplicate" size={18} />
                </RailIconButton>
                <RailIconButton
                  label={`Delete page ${pageNumber}`}
                  onClick={() => deletePage(page.id)}
                >
                  <Icon name="trash" size={18} />
                </RailIconButton>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="flex shrink-0 flex-col gap-1.5 border-t border-outline-variant pt-2">
        <button
          type="button"
          onClick={() => insertBlankPage(selectedPageId ?? null)}
          className="m3-state flex min-h-11 items-center justify-center gap-2 rounded-md border border-outline-variant bg-surface-container px-3 text-sm font-medium text-on-surface"
        >
          <Icon name="note-add" size={18} />
          Insert blank page
        </button>
        <label
          aria-label="Insert pages from another PDF"
          className="m3-state flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-on-primary"
        >
          <Icon name="library-add" size={18} />
          Insert from PDF
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={handleFileChange}
          />
        </label>
      </div>
    </aside>
  );
}
