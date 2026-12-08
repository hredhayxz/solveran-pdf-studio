import { useEffect, useRef } from 'react';
import { usePwaInstall } from '../lib/pwa';

/**
 * M3 filled button that triggers the platform install dialog for the PWA
 * ("Install Offline App").
 *
 * A11y contract:
 * - The `role="status"` live region exists in the DOM from mount (as an
 *   `sr-only` empty region), so the "Installed" confirmation is reliably
 *   announced instead of being a dynamically-inserted region.
 * - When installation completes, focus moves from the (unmounted) button to
 *   the status region so keyboard/screen-reader users keep their place and
 *   receive confirmation.
 * - Below the `sm` breakpoint the label hides and the button collapses to an
 *   icon-only 44px target — the install affordance stays reachable on phones
 *   where suppressing the native prompt would otherwise leave no install UI.
 */
export function InstallAppButton({ className = '' }: { className?: string }) {
  const { canInstall, isInstalled, isPending, install } = usePwaInstall();
  const statusRef = useRef<HTMLSpanElement>(null);
  const installedAtMount = useRef(isInstalled);

  useEffect(() => {
    if (isInstalled && !installedAtMount.current) {
      // Focus only on post-mount transitions (never on initial render).
      statusRef.current?.focus();
    }
  }, [isInstalled]);

  return (
    <>
      {!isInstalled && (
        <button
          type="button"
          onClick={() => void install()}
          disabled={!canInstall}
          aria-disabled={!canInstall}
          title={
            canInstall
              ? 'Install Solveran PDF Studio for full offline use'
              : 'Installation is handled by your browser menu on this device'
          }
          aria-label="Install app"
          className={`m3-state inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-full bg-primary px-3 text-sm font-medium text-on-primary transition-colors ease-emphasized sm:px-5 disabled:cursor-default disabled:opacity-60 ${className}`}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
            <path d="M11 3h2v8.17l2.59-2.58L17 10l-5 5-5-5 1.41-1.41L11 11.17V3Zm-6 14h14v4H5v-4Zm12 2H7v-2h10v2Z" />
          </svg>
          <span className="sr-only sm:not-sr-only">{isPending ? 'Installing…' : 'Install app'}</span>
        </button>
      )}
      <span
        ref={statusRef}
        role="status"
        tabIndex={-1}
        className={
          isInstalled
            ? `inline-flex h-11 items-center gap-2 rounded-full bg-primary-container px-3 text-sm font-medium text-on-primary-container outline-none sm:px-5 ${className}`
            : 'sr-only'
        }
      >
        {isInstalled && (
          <>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2Z" />
            </svg>
            <span className="sr-only sm:not-sr-only">Installed</span>
          </>
        )}
      </span>
    </>
  );
}
