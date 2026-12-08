import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

const isDom = typeof window !== 'undefined';

/**
 * Shared test harness: jsdom lacks `matchMedia`, and both the theme
 * controller and the PWA hook depend on it, so we install a controllable
 * mock plus a `setSystemPrefersDark` helper.
 */

type ChangeListener = (event: { matches: boolean }) => void;

let systemDark = false;
const mediaListeners = new Set<ChangeListener>();

/** Flip the mocked OS color-scheme preference and notify live listeners. */
export function setSystemPrefersDark(dark: boolean): void {
  systemDark = dark;
  for (const listener of mediaListeners) listener({ matches: dark });
}

if (isDom && typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('dark') ? systemDark : false,
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: ChangeListener) => {
        mediaListeners.add(listener);
      },
      removeEventListener: (_type: string, listener: ChangeListener) => {
        mediaListeners.delete(listener);
      },
      addListener: (listener: ChangeListener) => {
        mediaListeners.add(listener);
      },
      removeListener: (listener: ChangeListener) => {
        mediaListeners.delete(listener);
      },
      dispatchEvent: () => false,
    }),
  });
}

afterEach(() => {
  // Node-environment suites (e.g. build-config tests) have no DOM to reset.
  if (isDom) {
    cleanup();
    window.localStorage.clear();
    document.head.innerHTML = '';
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = '';
  }
  systemDark = false;
});

/* ------------------------------------------------------------------ */
/* Observers needed by framer-motion's whileInView / layout features.  */
/* ------------------------------------------------------------------ */
if (isDom && typeof (window as unknown as Record<string, unknown>).IntersectionObserver !== 'function') {
  class IntersectionObserverStub implements IntersectionObserver {
    readonly root: Element | Document | null = null;
    readonly rootMargin: string = '';
    readonly thresholds: readonly number[] = [];
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }
  Object.defineProperty(window, 'IntersectionObserver', {
    writable: true,
    configurable: true,
    value: IntersectionObserverStub,
  });
}

if (isDom && typeof (window as unknown as Record<string, unknown>).ResizeObserver !== 'function') {
  class ResizeObserverStub implements ResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  Object.defineProperty(window, 'ResizeObserver', {
    writable: true,
    configurable: true,
    value: ResizeObserverStub,
  });
}
