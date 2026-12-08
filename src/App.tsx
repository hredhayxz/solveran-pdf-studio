import { InstallAppButton } from './components/InstallAppButton';
import { ThemeToggle } from './components/ThemeToggle';

/**
 * App shell for the bootstrap milestone: M3 top app bar, trust pills, and a
 * placeholder body that the landing milestone replaces. Layout is fluid from
 * 320px phones to 2560px+ ultrawides (centered max-w-7xl content column).
 */
export default function App() {
  return (
    <div className="flex min-h-screen flex-col bg-surface text-on-surface">
      <header className="app-bar sticky top-0 z-40 border-b border-outline-variant bg-surface-container-low">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <a href="/" className="m3-state flex min-h-11 min-w-0 items-center gap-3 rounded-full py-1 pl-1 pr-4">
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
            <InstallAppButton />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-16 pt-12 sm:px-6 sm:pt-16">
        <section className="flex flex-col items-start gap-6">
          <div className="flex flex-wrap items-center gap-2">
            {['Zero Uploads', '100% Offline PWA', 'Unlimited Pages'].map((pill) => (
              <span
                key={pill}
                className="inline-flex h-8 items-center rounded-full border border-outline-variant bg-surface-container-low px-4 text-xs font-medium text-on-surface-variant"
              >
                {pill}
              </span>
            ))}
          </div>

          <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
            Private PDF tools that never leave{' '}
            <span className="text-primary">your device</span>
          </h1>

          <p className="max-w-2xl text-base leading-relaxed text-on-surface-variant sm:text-lg">
            Solveran PDF Studio is a blazing-fast, zero-backend PDF editor and
            utility suite. Every file is parsed, rendered and encrypted locally
            in your browser — nothing is ever uploaded.
          </p>

          <div className="mt-2 rounded-lg border border-outline-variant bg-surface-container-low px-5 py-4 text-sm text-on-surface-variant sm:text-base">
            Bootstrap milestone complete — the landing experience, editor
            workspace and tool suite arrive over the next milestones.
          </div>
        </section>
      </main>

      <footer className="app-footer border-t border-outline-variant bg-surface-container-low">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-start justify-between gap-2 px-4 py-6 text-sm text-on-surface-variant sm:flex-row sm:items-center sm:px-6">
          <p>© 2026 Solveran — Privacy-first engineering.</p>
          <p>100% client-side · No tracking · No uploads</p>
        </div>
      </footer>
    </div>
  );
}
