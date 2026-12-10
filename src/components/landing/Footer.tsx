import { TOOL_CATEGORIES } from '../../lib/tools';
import { setThemePreference, useTheme } from '../../lib/theme';
import { TOOLBOX_BY_CATEGORY, requestToolbox } from '../../features/tools/catalog';
import type { ThemePreference } from '../../lib/theme';

/**
 * Footer: navigation, privacy summary, keyboard-shortcut guide, and the M3
 * segmented theme switcher (System / Light / Dark) mirroring the header
 * toggle. Category links open the toolbox on a representative tool.
 */

const THEME_OPTIONS: readonly ThemePreference[] = ['system', 'light', 'dark'];

const SHORTCUTS: ReadonlyArray<[string, string]> = [
  ['Ctrl/⌘ + O', 'Open a PDF'],
  ['Ctrl/⌘ + Z', 'Undo'],
  ['Ctrl/⌘ + Y', 'Redo'],
  ['Ctrl/⌘ + S', 'Download'],
];

export function Footer({ onOpenToolbox }: { onOpenToolbox?: () => void }) {
  const { preference } = useTheme();

  return (
    <footer className="app-footer border-t border-outline-variant bg-surface-container-low">
      <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 sm:py-12">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary-container text-on-primary-container">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
                  <path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm8 1.5V8h4.5L14 3.5ZM8 12h8v2H8v-2Zm0 4h8v2H8v-2Z" />
                </svg>
              </span>
              <p className="font-semibold">Solveran PDF Studio</p>
            </div>
            <p className="mt-1 text-sm text-on-surface-variant">
              Private PDF tools, right in your browser.
            </p>
            <p className="mt-4 text-xs text-on-surface-variant">© 2026 Solveran</p>
          </div>

          <nav aria-label="Tool categories">
            <p className="text-sm font-semibold">Tools</p>
            <ul className="mt-3 space-y-2">
              {TOOL_CATEGORIES.map((category) => {
                const toolboxId = TOOLBOX_BY_CATEGORY[category];
                return (
                  <li key={category}>
                    <a
                      href="#features"
                      onClick={(event) => {
                        if (!toolboxId) return; // 'Editor' has no toolbox screen.
                        event.preventDefault();
                        if (onOpenToolbox) onOpenToolbox();
                        else requestToolbox(toolboxId);
                      }}
                      className="m3-state inline-flex min-h-11 items-center rounded-sm text-sm text-on-surface-variant hover:text-on-surface"
                    >
                      {category}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div>
            <p className="text-sm font-semibold">Privacy &amp; shortcuts</p>
            <a
              href="#privacy"
              className="mt-3 inline-flex min-h-11 items-center text-sm text-on-surface-variant hover:text-on-surface"
            >
              Privacy promise
            </a>
            <details className="mt-3">
              <summary className="m3-state inline-flex min-h-11 cursor-pointer items-center text-sm">Keyboard shortcuts</summary>
              <dl className="mt-2 space-y-1 text-xs text-on-surface-variant">
                {SHORTCUTS.map(([keys, action]) => (
                  <div key={keys} className="flex justify-between gap-4">
                    <dt className="font-medium text-on-surface">{keys}</dt>
                    <dd>{action}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-[11px]">Shortcuts activate with the editor workspace.</p>
            </details>
          </div>

          <div>
            <p className="text-sm font-semibold">Theme</p>
            <div
              role="group"
              aria-label="Theme preference"
              className="mt-3 inline-flex rounded-full border border-outline-variant bg-surface-container p-1"
            >
              {THEME_OPTIONS.map((option) => {
                const active = preference === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setThemePreference(option)}
                    aria-pressed={active}
                    className={
                      (active
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-on-surface') +
                      ' m3-state min-h-9 rounded-full px-4 text-xs font-medium capitalize ease-emphasized transition-colors'
                    }
                  >
                    {option === 'system' ? 'System' : option === 'light' ? 'Light' : 'Dark'}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-outline-variant pt-6 text-xs text-on-surface-variant sm:flex-row sm:items-center">
          <p>100% client-side · No tracking · No uploads</p>
          <a
            href="https://solveran.com"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Solveran website"
            className="m3-state inline-flex min-h-11 items-center rounded-sm hover:text-on-surface"
          >
            Solveran
          </a>
        </div>
      </div>
    </footer>
  );
}
