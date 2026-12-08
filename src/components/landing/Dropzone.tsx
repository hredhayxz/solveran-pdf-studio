import { useCallback, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, KeyboardEvent } from 'react';
import { Icon } from '../icons';

/**
 * Hero drop zone: the one honest promise of this milestone. Files are picked
 * (or dropped), validated as PDFs entirely client-side, and handed to the
 * rest of the app through the `solveran:open-pdf` window event — the actual
 * PDF engine lands in the next milestone, and the copy says so plainly.
 */

/** Human-readable byte size: plain B below 1 KiB, one decimal from KB up. */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'] as const;
  let value = bytes;
  let unitIndex = -1;
  do {
    value /= 1024;
    unitIndex += 1;
  } while (value >= 1024 && unitIndex < units.length - 1);
  const unit = units[unitIndex] ?? 'GB';
  return `${value.toFixed(1)} ${unit}`;
}

function isPdf(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

const NOT_PDF_MESSAGE = 'Not a PDF — please choose a .pdf file';
const OPEN_PDF_EVENT = 'solveran:open-pdf';

export function Dropzone({ className = '' }: { className?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openPicker = useCallback(() => {
    inputRef.current?.click();
  }, []);

  const acceptFile = useCallback((incoming: File | undefined) => {
    // A PDF by MIME type or extension — never trust the type alone.
    if (!incoming || !isPdf(incoming)) {
      setFile(null);
      setError(NOT_PDF_MESSAGE);
      return;
    }
    setFile(incoming);
    setError(null);
    setIsDragging(false);
    window.dispatchEvent(new CustomEvent(OPEN_PDF_EVENT, { detail: incoming }));
  }, []);

  /** Hidden input change: a cancelled dialog fires with no file — silent no-op. */
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    if (!picked) return;
    acceptFile(picked);
    // Clear so picking the same file again still fires `change`.
    event.target.value = '';
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openPicker();
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    // Ignore leave events bubbling from child elements — the drag is still
    // inside the zone (otherwise the highlight flickers while crossing
    // inner text).
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    acceptFile(event.dataTransfer?.files?.[0]);
  };

  const reset = () => {
    setFile(null);
    setError(null);
    setIsDragging(false);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div className={className}>
      <div
        role="button"
        tabIndex={0}
        aria-label="Open a PDF file"
        data-testid="dropzone"
        data-dragging={isDragging ? 'true' : 'false'}
        onClick={openPicker}
        onKeyDown={handleKeyDown}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`w-full rounded-xl border-2 border-dashed border-outline-variant bg-surface-container-low p-8 text-center transition-colors ease-emphasized sm:p-12 ${
          isDragging ? 'border-primary bg-primary-container text-on-primary-container' : ''
        }`}
      >
        {file ? (
          <>
            <Icon name="check" size={28} />
            <p
              data-testid="dropzone-filename"
              className="mt-3 break-words text-base font-medium text-on-surface"
            >
              {file.name}
            </p>
            <p className="mt-1 text-sm text-on-surface-variant">{formatFileSize(file.size)}</p>
            <p className="mx-auto mt-4 max-w-md text-sm text-on-surface-variant">
              The PDF engine lands in the next milestone — your file stays local.
            </p>
          </>
        ) : (
          <>
            <Icon name="upload" size={32} />
            <p className="mt-3 text-base font-medium text-on-surface">Drag &amp; drop your PDF here</p>
            <p className="mt-1 text-sm text-on-surface-variant">
              or browse your device — files never leave it
            </p>
            {error && (
              <p role="alert" className="mx-auto mt-4 max-w-md text-sm font-medium text-error">
                {error}
              </p>
            )}
          </>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        data-testid="dropzone-input"
        aria-hidden="true"
        tabIndex={-1}
        onChange={handleChange}
      />
      {file && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={reset}
            className="m3-state inline-flex min-h-11 items-center rounded-full bg-secondary-container px-5 text-sm font-medium text-on-secondary-container transition-colors ease-emphasized"
          >
            Choose another file
          </button>
        </div>
      )}
    </div>
  );
}
