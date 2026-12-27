import { useEffect, useRef, useState } from 'react';
import { EditorToolbar, TOOL_HINTS } from './EditorToolbar';
import { InspectorPanel } from './InspectorPanel';
import { ThumbnailRail } from './ThumbnailRail';
import { CanvasStage } from './CanvasStage';
import { useEditor, loadDocument, setError, closeDocument } from './store';
import { Icon } from '../../components/icons';
import { Dropzone } from '../../components/landing/Dropzone';
import { SignatureDialog } from './SignatureDialog';
import type { ToolId } from './types';

/**
 * Full editor workspace: toolbar / thumbnail rail / canvas / inspector.
 * Responsive behavior: rail hidden below lg (drawer), inspector hidden
 * below xl (drawer), touch-friendly controls throughout.
 */

export interface PendingFile {
  bytes: Uint8Array;
  name: string;
}

export function EditorWorkspace({
  pendingFile,
  onConsumed,
  onClosed,
}: {
  pendingFile: PendingFile | null;
  onConsumed: () => void;
  /** User closed the editor → back to the landing page. */
  onClosed: () => void;
}) {
  const state = useEditor();
  const [railOpen, setRailOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordMode, setPasswordMode] = useState(false);
  /** Open once when the signature tool is chosen; closing keeps the tool. */
  const [signaturePrompt, setSignaturePrompt] = useState(false);
  const previousTool = useRef<ToolId>(state.tool);
  const pendingRef = useRef<PendingFile | null>(null);

  useEffect(() => {
    if (!pendingFile) return;
    pendingRef.current = pendingFile;
    setPasswordMode(false);
    setPassword('');
    loadDocument(pendingFile.bytes, pendingFile.name)
      .then(() => onConsumed())
      .catch((error: unknown) => {
        if (error instanceof Error && /password/i.test(error.message)) {
          setPasswordMode(true);
        } else {
          onConsumed();
        }
      });
  }, [pendingFile, onConsumed]);

  // On screens where the inspector is not docked (below xl), selecting an
  // annotation opens the Properties drawer automatically — otherwise a click
  // looks like it did nothing because the controls are off-screen.
  // Prompt for a signature when the tool is activated, not on every render.
  // Closing the prompt leaves the tool active so the next page click places
  // the signature — otherwise choosing and placing could never both happen.
  useEffect(() => {
    if (state.tool === 'signature' && previousTool.current !== 'signature') {
      setSignaturePrompt(true);
    }
    previousTool.current = state.tool;
  }, [state.tool]);

  const selectedAnnotationId = state.selectedAnnotationId;
  useEffect(() => {
    if (!selectedAnnotationId) return;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    if (window.matchMedia('(max-width: 1279px)').matches) setInspectorOpen(true);
  }, [selectedAnnotationId]);

  const retryWithPassword = async (): Promise<void> => {
    const file = pendingRef.current;
    if (!file) return;
    try {
      await loadDocument(file.bytes, file.name, password);
      setPasswordMode(false);
      setPassword('');
      onConsumed();
    } catch {
      setError('Incorrect password — please try again.');
    }
  };

  if (!state.document) {
    return (
      <main className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
        {passwordMode ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Password required"
            data-testid="password-dialog"
            className="mx-auto max-w-md rounded-lg border border-outline-variant bg-surface-container-low p-6"
          >
            <h2 className="text-lg font-semibold">Password required</h2>
            <p className="mt-1 text-sm text-on-surface-variant">
              This PDF is encrypted. Enter its open password to continue —
              decryption happens locally, the password never leaves your device.
            </p>
            <form
              className="mt-4 flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void retryWithPassword();
              }}
            >
              <input
                type="password"
                aria-label="PDF password"
                data-testid="password-input"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoFocus
                className="h-11 rounded-md border border-outline-variant bg-surface px-3 text-sm text-on-surface"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="m3-state min-h-11 flex-1 rounded-full bg-primary px-5 text-sm font-medium text-on-primary"
                >
                  Unlock
                </button>
                <button
                  type="button"
                  aria-label="Cancel unlock"
                  className="m3-state min-h-11 rounded-full border border-outline-variant px-5 text-sm font-medium text-on-surface-variant"
                  onClick={() => {
                    setPasswordMode(false);
                    onClosed();
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Open a PDF to start editing
            </h1>
            <p className="mt-2 text-sm text-on-surface-variant">
              Everything happens on this device — rendering, annotation and
              export included.
            </p>
            <div className="mt-6">
              <Dropzone className="max-w-none" />
            </div>
            <button
              type="button"
              onClick={onClosed}
              className="m3-state mt-6 min-h-11 rounded-full border border-outline-variant px-5 text-sm font-medium text-on-surface-variant"
            >
              Back to home
            </button>
          </div>
        )}
        {state.error && (
          <div role="alert" className="mx-auto mt-6 max-w-2xl rounded-md border border-error bg-error-container px-4 py-3 text-sm text-on-error-container">
            {state.error}
          </div>
        )}
      </main>
    );
  }

  return (
    <div className="flex h-[calc(100vh-4rem)] supports-[height:100dvh]:h-[calc(100dvh-4rem)] flex-col">
      <EditorToolbar />
      {state.error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 border-b border-error bg-error-container px-4 py-2 text-sm text-on-error-container"
        >
          <span>{state.error}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setError(null)}
            className="m3-state min-h-9 rounded-full px-3 font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Signature vault dialog: opens when the tool is chosen, closes on
          pick/save while the tool stays active for placement. */}
      {signaturePrompt && <SignatureDialog onClose={() => setSignaturePrompt(false)} />}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Thumbnail rail: docked on desktop, drawer on smaller screens. */}
        <div className="hidden h-full min-h-0 lg:block">
          <ThumbnailRail />
        </div>

        <div className="relative min-h-0 flex-1">
          <CanvasStage />
          {/* Mobile drawers */}
          <button
            type="button"
            aria-label="Open page panel"
            onClick={() => setRailOpen(true)}
            className="m3-state absolute left-3 top-3 z-20 inline-flex min-h-10 items-center gap-2 rounded-full border border-outline-variant bg-surface-container-high/95 px-3.5 text-sm font-medium text-on-surface shadow-sm backdrop-blur-sm lg:hidden"
          >
            <Icon name="pages" size={16} /> Pages
          </button>
          <button
            type="button"
            aria-label="Open inspector"
            onClick={() => setInspectorOpen(true)}
            className="m3-state absolute right-3 top-3 z-20 inline-flex min-h-10 items-center gap-2 rounded-full border border-outline-variant bg-surface-container-high/95 px-3.5 text-sm font-medium text-on-surface shadow-sm backdrop-blur-sm xl:hidden"
          >
            <Icon name="properties" size={16} /> Properties
          </button>
          {railOpen && (
            <div className="absolute inset-0 z-30 flex lg:hidden">
              <div className="h-full w-72 max-w-[calc(100vw-3rem)] bg-surface shadow-xl">
                <ThumbnailRail onClose={() => setRailOpen(false)} />
              </div>
              <button
                type="button"
                aria-label="Close page panel overlay"
                className="flex-1"
                style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
                onClick={() => setRailOpen(false)}
              />
            </div>
          )}
          {inspectorOpen && (
            <div className="absolute inset-0 z-30 flex xl:hidden">
              <button
                type="button"
                aria-label="Close inspector overlay"
                className="flex-1"
                style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
                onClick={() => setInspectorOpen(false)}
              />
              <div className="h-full w-80 max-w-[calc(100vw-3rem)] bg-surface shadow-xl">
                <InspectorPanel onClose={() => setInspectorOpen(false)} />
              </div>
            </div>
          )}
        </div>

        <div className="hidden h-full min-h-0 xl:block">
          <InspectorPanel />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-outline-variant bg-surface-container-low px-3 py-1 text-[11px] text-on-surface-variant sm:px-4">
        <button
          type="button"
          onClick={onClosed}
          className="m3-state min-h-9 shrink-0 rounded-full px-3 font-medium hover:text-on-surface"
        >
          Close editor
        </button>
        <p data-testid="tool-hint" className="hidden truncate text-center md:block">
          {TOOL_HINTS[state.tool] ??
            'Everything is processed locally — export before closing to keep annotations.'}
        </p>
        <button
          type="button"
          onClick={closeDocument}
          className="m3-state min-h-9 shrink-0 rounded-full px-3 font-medium hover:text-on-surface"
        >
          Close document
        </button>
      </div>
    </div>
  );
}

export type { ToolId };
