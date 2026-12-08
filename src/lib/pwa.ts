import { useEffect, useRef, useState } from 'react';

/**
 * Install-experience hook for the offline PWA.
 *
 * Captures the browser's `beforeinstallprompt` event (Chrome/Edge/Android)
 * so we can trigger the platform install dialog from our own M3 button —
 * the "Install Offline App" action on the landing page and app bar.
 *
 * Contract notes:
 * - `prompt()` may only be called once per event; after any attempt the event
 *   is consumed and `canInstall` drops until the browser fires again.
 * - `install()` never throws: consumed/expired events degrade to
 *   `'unavailable'` instead of surfacing unhandled rejections.
 * - Installed state persists across sessions via a local flag (plus the
 *   standalone display-mode and `getInstalledRelatedApps` when available),
 *   so returning users in a normal tab still see the installed state.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

export interface PwaInstallState {
  /** Platform dialog is available and can be triggered. */
  canInstall: boolean;
  /** The app is running as an installed PWA (or was installed before). */
  isInstalled: boolean;
  /** True from when install is triggered until the choice resolves. */
  isPending: boolean;
  /** Never rejects. */
  install(): Promise<InstallOutcome>;
}

const INSTALLED_FLAG_KEY = 'solveran-pwa-installed';

function readStandaloneMode(): boolean {
  try {
    return window.matchMedia('(display-mode: standalone)').matches;
  } catch {
    return false;
  }
}

function readInstalledFlag(): boolean {
  try {
    return window.localStorage.getItem(INSTALLED_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

/** Optional modern API; unavailable or empty in most engines. */
async function detectInstalledRelatedApp(): Promise<boolean> {
  try {
    const nav = navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<Array<{ id?: string; platform: string }>>;
    };
    if (typeof nav.getInstalledRelatedApps !== 'function') return false;
    const related = await nav.getInstalledRelatedApps();
    return related.length > 0;
  } catch {
    return false;
  }
}

function markInstalled(): void {
  try {
    window.localStorage.setItem(INSTALLED_FLAG_KEY, '1');
  } catch {
    /* Private mode: in-memory state still updates. */
  }
}

export function usePwaInstall(): PwaInstallState {
  const [deferredEvent, setDeferredEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(
    () => readStandaloneMode() || readInstalledFlag(),
  );
  const [isPending, setIsPending] = useState(false);
  const pendingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void detectInstalledRelatedApp().then((detected) => {
      if (!cancelled && detected) {
        markInstalled();
        setIsInstalled(true);
      }
    });

    const onBeforeInstallPrompt = (event: Event): void => {
      // Prevent the mini-infobar; we own the install affordance.
      event.preventDefault();
      setDeferredEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = (): void => {
      markInstalled();
      setDeferredEvent(null);
      setIsInstalled(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      cancelled = true;
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async (): Promise<InstallOutcome> => {
    const event = deferredEvent;
    if (!event || pendingRef.current) return 'unavailable';
    pendingRef.current = true;
    setIsPending(true);
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === 'accepted') {
        markInstalled();
        setIsInstalled(true);
      }
      return choice.outcome;
    } catch {
      // Consumed/expired events reject (InvalidStateError) — degrade quietly.
      return 'unavailable';
    } finally {
      // prompt() is single-shot per event: always consume it after an attempt.
      pendingRef.current = false;
      setIsPending(false);
      setDeferredEvent(null);
    }
  };

  return {
    canInstall: deferredEvent !== null,
    isInstalled,
    isPending,
    install,
  };
}
