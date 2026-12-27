import { useEffect, useRef, useState } from 'react';
import {
  deleteSignature,
  listSignatures,
  saveSignature,
} from './signatureVault';
import type { SavedSignature } from './signatureVault';

/**
 * M3 modal for creating and managing reusable signatures: draw on a canvas
 * pad, type a name in a script font, or upload a transparent PNG. Saved
 * entries persist in the signature vault (IndexedDB, memory fallback).
 */

const PAD_WIDTH = 320;
const PAD_HEIGHT = 140;
const SCRIPT_FONT = "'Segoe Script','Brush Script MT',cursive";
const LAST_SIGNATURE_KEY = 'solveran-last-signature';
/** 1×1 transparent PNG fallback when canvas rendering is unavailable (jsdom). */
const EMPTY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

type Mode = 'draw' | 'type' | 'upload';

function renderTypedSignature(text: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = PAD_WIDTH;
  canvas.height = PAD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return EMPTY_PNG;
  ctx.fillStyle = '#1f1f1f';
  ctx.font = `48px ${SCRIPT_FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 16, PAD_HEIGHT / 2);
  return canvas.toDataURL('image/png');
}

export function SignatureDialog({ onClose }: { onClose: () => void }) {
  const [mode, setMode] = useState<Mode>('draw');
  const [name, setName] = useState('My signature');
  const [typed, setTyped] = useState('');
  const [uploadedDataUrl, setUploadedDataUrl] = useState<string | null>(null);
  const [hasInk, setHasInk] = useState(false);
  const [saved, setSaved] = useState<SavedSignature[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    listSignatures()
      .then((entries) => {
        if (!cancelled) setSaved(entries);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const refreshSaved = (): void => {
    listSignatures()
      .then((entries) => setSaved(entries))
      .catch(() => undefined);
  };

  const getCtx = (): CanvasRenderingContext2D | null =>
    canvasRef.current?.getContext('2d') ?? null;

  const toPadCoords = (
    canvas: HTMLCanvasElement,
    event: React.PointerEvent<HTMLCanvasElement>,
  ): { x: number; y: number } => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
    const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  };

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    const canvas = canvasRef.current;
    const ctx = getCtx();
    if (!canvas || !ctx) return;
    drawingRef.current = true;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // jsdom / released pointers: capture is best-effort.
    }
    const pt = toPadCoords(canvas, event);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    const canvas = canvasRef.current;
    const ctx = getCtx();
    if (!canvas || !ctx || !drawingRef.current) return;
    const pt = toPadCoords(canvas, event);
    ctx.strokeStyle = '#1f1f1f';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    setHasInk(true);
  };

  const onPointerUp = (): void => {
    drawingRef.current = false;
  };

  const clearPad = (): void => {
    const ctx = getCtx();
    if (ctx) ctx.clearRect(0, 0, PAD_WIDTH, PAD_HEIGHT);
    setHasInk(false);
  };

  const hasContent =
    mode === 'draw' ? hasInk : mode === 'type' ? typed.trim().length > 0 : uploadedDataUrl !== null;

  const handleSave = async (): Promise<void> => {
    let dataUrl: string | null = null;
    if (mode === 'draw' && hasInk) {
      try {
        dataUrl = canvasRef.current?.toDataURL('image/png') ?? null;
      } catch {
        dataUrl = null;
      }
    } else if (mode === 'type' && typed.trim()) {
      dataUrl = renderTypedSignature(typed.trim());
    } else if (mode === 'upload') {
      dataUrl = uploadedDataUrl;
    }
    if (!dataUrl) return;
    await saveSignature(name, dataUrl);
    try {
      // Make the signature just created the active one, so the very next page
      // click places it (previously only *reusing* a saved entry did this).
      window.localStorage.setItem(LAST_SIGNATURE_KEY, dataUrl);
    } catch {
      /* Storage unavailable: placement will ask again. */
    }
    onClose();
  };

  const useSignature = (entry: SavedSignature): void => {
    try {
      // The canvas reads this key as an image source, so it must hold the
      // data URL — storing the vault id here silently broke every reuse.
      window.localStorage.setItem(LAST_SIGNATURE_KEY, entry.dataUrl);
    } catch {
      // Storage unavailable (private mode): still close with the pick.
    }
    onClose();
  };

  const removeSaved = async (entry: SavedSignature): Promise<void> => {
    await deleteSignature(entry.id);
    refreshSaved();
  };

  const tabClass = (active: boolean): string =>
    `m3-state min-h-11 rounded-full px-4 text-sm font-medium ${
      active ? 'bg-primary text-on-primary' : 'text-on-surface-variant'
    }`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Signature pad"
        data-testid="signature-dialog"
        className="max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto rounded-xl border border-outline-variant bg-surface p-4 sm:p-5"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="text-base font-medium text-on-surface">Signature</h2>

        <div className="flex gap-2" role="tablist" aria-label="Signature input mode">
          <button type="button" role="tab" aria-selected={mode === 'draw'} className={tabClass(mode === 'draw')} onClick={() => setMode('draw')}>
            Draw
          </button>
          <button type="button" role="tab" aria-selected={mode === 'type'} className={tabClass(mode === 'type')} onClick={() => setMode('type')}>
            Type
          </button>
          <button type="button" role="tab" aria-selected={mode === 'upload'} className={tabClass(mode === 'upload')} onClick={() => setMode('upload')}>
            Upload
          </button>
        </div>

        <div hidden={mode !== 'draw'}>
          <canvas
            ref={canvasRef}
            width={PAD_WIDTH}
            height={PAD_HEIGHT}
            data-testid="signature-pad"
            aria-label="Signature drawing pad"
            className="w-full touch-none rounded-md border border-outline-variant bg-surface-container-lowest"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
          />
          <button
            type="button"
            aria-label="Clear signature"
            data-testid="clear-signature"
            onClick={clearPad}
            className="m3-state mt-2 min-h-11 rounded-full border border-outline-variant px-4 text-sm text-on-surface"
          >
            Clear
          </button>
        </div>

        <div hidden={mode !== 'type'}>
          <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-on-surface-variant" htmlFor="signature-typed-text">
            Signature text
          </label>
          <input
            id="signature-typed-text"
            type="text"
            aria-label="Type signature text"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className="min-h-11 w-full rounded-md border border-outline-variant bg-surface px-3 text-sm text-on-surface"
          />
          <div
            data-testid="typed-preview"
            className="mt-2 flex h-14 items-center overflow-hidden rounded-md border border-outline-variant bg-surface-container-low px-3"
          >
            <span style={{ fontFamily: SCRIPT_FONT, fontSize: 28 }} className="text-on-surface">
              {typed.trim() || 'Your signature'}
            </span>
          </div>
        </div>

        <div hidden={mode !== 'upload'}>
          <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-on-surface-variant" htmlFor="signature-upload-input">
            Signature image
          </label>
          <input
            id="signature-upload-input"
            type="file"
            accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
            aria-label="Upload signature image"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => setUploadedDataUrl(String(reader.result));
              reader.readAsDataURL(file);
            }}
            className="w-full text-xs text-on-surface-variant file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-secondary-container file:px-3.5 file:py-2 file:text-xs file:font-medium file:text-on-secondary-container"
          />
          {uploadedDataUrl && (
            <img
              src={uploadedDataUrl}
              alt="Uploaded signature preview"
              className="mt-2 max-h-16 rounded-md border border-outline-variant"
            />
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-on-surface-variant" htmlFor="signature-name-input">
            Name
          </label>
          <input
            id="signature-name-input"
            type="text"
            aria-label="Signature name"
            data-testid="signature-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="min-h-11 w-full rounded-md border border-outline-variant bg-surface px-3 text-sm text-on-surface"
          />
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            aria-label="Cancel"
            onClick={onClose}
            className="m3-state min-h-11 rounded-full px-4 text-sm text-on-surface-variant"
          >
            Cancel
          </button>
          <button
            type="button"
            aria-label="Save signature"
            data-testid="save-signature"
            disabled={!hasContent}
            onClick={() => void handleSave()}
            className="m3-state min-h-11 rounded-full bg-primary px-4 text-sm font-medium text-on-primary disabled:opacity-40"
          >
            Save
          </button>
        </div>

        {saved.length > 0 && (
          <div>
            <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-on-surface-variant">
              Saved signatures
            </h3>
            <ul className="space-y-2">
              {saved.map((entry) => (
                <li key={entry.id} className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm text-on-surface">{entry.name}</span>
                  <span className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      aria-label={`Use signature ${entry.name}`}
                      onClick={() => useSignature(entry)}
                      className="m3-state min-h-11 rounded-full bg-secondary-container px-3 text-sm text-on-secondary-container"
                    >
                      Use
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete signature ${entry.name}`}
                      onClick={() => void removeSaved(entry)}
                      className="m3-state min-h-11 rounded-full bg-error-container px-3 text-sm text-on-error-container"
                    >
                      Delete
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
