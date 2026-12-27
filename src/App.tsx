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
import { Logo } from './components/Logo';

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
          <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6">
            <a
              href={view === 'landing' ? '#top' : undefined}
              onClick={(event) => {
                if (view !== 'landing') {
                  event.preventDefault();
                  closeWorkspace();
                }
              }}
              className="m3-state flex min-h-11 min-w-0 items-center gap-2.5 rounded-full py-1 pl-1 pr-3 sm:gap-3 sm:pr-4"
            >
              <Logo size={38} className="shrink-0" />
              <span className="truncate text-base font-semibold tracking-tight sm:text-lg">
                Solveran <span className="text-primary">PDF Studio</span>
              </span>
            </a>
            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              {view === 'landing' && (
                <button
                  type="button"
                  onClick={() => openToolbox()}
                  title="Open Toolbox"
                  className="m3-state inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-full border border-outline-variant px-3 text-sm font-medium text-on-surface-variant sm:px-4"
                >
                  <Icon name="properties" size={18} />
                  <span className="sr-only sm:not-sr-only">Toolbox</span>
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

        {view === 'landing' && <Footer onOpenToolbox={openToolbox} />}
      </div>
    </AppLazyMotion>
  );
}
