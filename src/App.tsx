import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { InstallAppButton } from './components/InstallAppButton';
import { ThemeToggle } from './components/ThemeToggle';
import { AppLazyMotion } from './components/motion/Reveal';
import { Hero } from './components/landing/Hero';
import { FeaturesGrid } from './components/landing/FeaturesGrid';
import { PrivacySection } from './components/landing/PrivacySection';
import { DeveloperSection } from './components/landing/DeveloperSection';
import { Footer } from './components/landing/Footer';

// The entire editor graph (workspace, services, pdf.js/pdf-lib/qpdf
// engines) is code-split out of the initial payload: it loads only when a
// user actually opens a PDF.
const EditorWorkspace = lazy(() =>
  import('./features/editor/EditorWorkspace').then((m) => ({ default: m.EditorWorkspace })),
);
// Same deal for the toolbox: its panels pull the qpdf/pdf-lib engines, which
// must never sit in the landing page's entry bundle.
const ToolsWorkspace = lazy(() =>
  import('./features/tools/ToolsWorkspace').then((m) => ({ default: m.ToolsWorkspace })),
);
import type { PendingFile } from './features/editor/EditorWorkspace';
import type { ToolboxToolId } from './features/tools/catalog';
import { Icon } from './components/icons';

type View = 'landing' | 'editor' | 'tools';

/**
 * Solveran PDF Studio: landing page ⇄ editor workspace ⇄ toolbox. A PDF
 * opened from the hero dropzone (or the `solveran:open-pdf` event) switches
 * to the editor; the toolbox hosts the quick-action tools that work on a file
 * without opening a document.
 */
export default function App() {
  const [view, setView] = useState<View>('landing');
  const [pendingFile, setPendingFile] = useState<PendingFile | null>(null);
  const [toolboxTool, setToolboxTool] = useState<ToolboxToolId>('unlock');

  useEffect(() => {
    const onOpenPdf = async (event: Event): Promise<void> => {
      const file = (event as CustomEvent<File>).detail as File;
      const buffer = await file.arrayBuffer();
      setPendingFile({ bytes: new Uint8Array(buffer), name: file.name });
      setView('editor');
    };
    // Landing cards and quick-launch chips deep-link into one toolbox tool.
    const onOpenTool = (event: Event): void => {
      const detail = (event as CustomEvent<ToolboxToolId>).detail;
      if (detail) setToolboxTool(detail);
      setView('tools');
    };
    window.addEventListener('solveran:open-pdf', onOpenPdf as EventListener);
    window.addEventListener('solveran:open-tool', onOpenTool as EventListener);
    return () => {
      window.removeEventListener('solveran:open-pdf', onOpenPdf as EventListener);
      window.removeEventListener('solveran:open-tool', onOpenTool as EventListener);
    };
  }, []);

  const consumePending = useCallback(() => setPendingFile(null), []);
  const closeWorkspace = useCallback(() => {
    setView('landing');
    setPendingFile(null);
  }, []);
  const openToolbox = useCallback((tool?: ToolboxToolId) => {
    if (tool) setToolboxTool(tool);
    setView('tools');
  }, []);

  return (
    <AppLazyMotion>
      <div className="flex min-h-screen flex-col bg-surface text-on-surface">
        <header className="app-bar sticky top-0 z-40 border-b border-outline-variant bg-surface-container-low">
          <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
            <a
              href={view === 'landing' ? '#top' : undefined}
              onClick={(event) => {
                if (view !== 'landing') {
                  event.preventDefault();
                  closeWorkspace();
                }
              }}
              className="m3-state flex min-h-11 min-w-0 items-center gap-3 rounded-full py-1 pl-1 pr-4"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary-container text-on-primary-container">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
                  <path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm8 1.5V8h4.5L14 3.5ZM8 12h8v2H8v-2Zm0 4h8v2H8v-2Z" />
                </svg>
              </span>
              <span className="truncate text-base font-semibold tracking-tight sm:text-lg">
                Solveran <span className="text-primary">PDF Studio</span>
              </span>
            </a>
            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              {view === 'landing' && (
                <button
                  type="button"
                  onClick={() => openToolbox()}
                  className="m3-state hidden min-h-11 items-center gap-2 rounded-full border border-outline-variant px-4 text-sm font-medium text-on-surface-variant sm:inline-flex"
                >
                  <Icon name="properties" size={18} /> Toolbox
                </button>
              )}
              <InstallAppButton />
              <ThemeToggle />
            </div>
          </div>
        </header>

        {view === 'landing' && (
          <main id="top">
            <Hero onOpenToolbox={() => openToolbox()} />
            <FeaturesGrid onOpenTool={openToolbox} />
            <PrivacySection />
            <DeveloperSection />
          </main>
        )}

        {view === 'tools' && (
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center p-10 text-on-surface-variant">
                Preparing the toolbox…
              </div>
            }
          >
            <ToolsWorkspace initialTool={toolboxTool} onClose={closeWorkspace} />
          </Suspense>
        )}

        {view === 'editor' && (
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center p-10 text-on-surface-variant">
                Preparing the editor…
              </div>
            }
          >
            <EditorWorkspace
              pendingFile={pendingFile}
              onConsumed={consumePending}
              onClosed={closeWorkspace}
            />
          </Suspense>
        )}

        {view === 'landing' && <Footer onOpenToolbox={() => openToolbox()} />}
      </div>
    </AppLazyMotion>
  );
}
