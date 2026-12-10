import { useSyncExternalStore } from 'react';

/**
 * Theme controller backing the M3 light/dark/system system.
 *
 * The pre-paint inline script in `index.html` already applied the resolved
 * theme class before first paint; this module owns all changes afterwards,
 * persisting the raw preference (`system` resolves live on every OS change).
 */

export type ThemePreference = 'system' | 'light' | 'dark';

export interface ThemeSnapshot {
  /** Raw user preference as persisted in localStorage. */
  preference: ThemePreference;
  /** Effective resolution after applying `system` against the OS setting. */
  isDark: boolean;
}

export const THEME_STORAGE_KEY = 'solveran-theme';
const PREFERENCE_VALUES: readonly ThemePreference[] = ['system', 'light', 'dark'];

function loadPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return PREFERENCE_VALUES.find((value) => value === stored) ?? 'light';
  } catch {
    return 'light';
  }
}

function systemPrefersDark(): boolean {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

/** Mobile browser-chrome colors synced to the effective theme. */
export const THEME_META_COLORS = { light: '#ffffff', dark: '#131314' } as const;

function applyDocumentTheme(isDark: boolean): void {
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';
  try {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute(
        'content',
        isDark ? THEME_META_COLORS.dark : THEME_META_COLORS.light,
      );
  } catch {
    /* Meta theme-color is progressive enhancement. */
  }
}

/* ------------------------------------------------------------------ */
/* Minimal external store                                              */
/* ------------------------------------------------------------------ */

const listeners = new Set<() => void>();

let preference: ThemePreference = loadPreference();
let cachedSnapshot: ThemeSnapshot = { preference, isDark: resolveIsDark() };

function resolveIsDark(): boolean {
  return preference === 'dark' || (preference === 'system' && systemPrefersDark());
}

function emit(): void {
  const isDark = resolveIsDark();
  cachedSnapshot = { preference, isDark };
  applyDocumentTheme(isDark);
  for (const listener of listeners) listener();
}

/** Follow OS scheme changes while the preference is `system`. */
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  try {
    window
      .matchMedia('(prefers-color-scheme: dark)')
      .addEventListener('change', () => {
        if (preference === 'system') emit();
      });
  } catch {
    /* Very old engines: system changes simply won't live-track. */
  }
}

/** Cross-tab sync: follow storage writes made by other app tabs. */
if (typeof window !== 'undefined') {
  try {
    window.addEventListener('storage', (event) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const incoming = loadPreference();
      if (incoming === preference) return;
      preference = incoming;
      emit();
    });
  } catch {
    /* Storage events unavailable: single-tab operation. */
  }
}

export function getThemeSnapshot(): ThemeSnapshot {
  return cachedSnapshot;
}

export function subscribeToTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setThemePreference(next: ThemePreference): void {
  if (!PREFERENCE_VALUES.includes(next)) return;
  const changed = next !== preference;
  preference = next;
  // Persist even when it matches the current preference: the default is
  // Light, and clicking Light must still record that as an explicit choice
  // (otherwise a later OS change could silently move a "light" user).
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    /* Storage unavailable (private mode): keep in-memory preference. */
  }
  if (changed) emit();
}

/** React binding: re-renders components on preference/resolution changes. */
export function useTheme(): ThemeSnapshot {
  return useSyncExternalStore(subscribeToTheme, getThemeSnapshot, getThemeSnapshot);
}

/** Idempotent sync of the persisted preference into the DOM. Safe on mount. */
export function initTheme(): ThemeSnapshot {
  preference = loadPreference();
  emit();
  return cachedSnapshot;
}

/** Cycle order used by the header/footer theme toggle. */
export const THEME_CYCLE: readonly ThemePreference[] = ['system', 'light', 'dark'];

export function nextThemePreference(current: ThemePreference): ThemePreference {
  const index = THEME_CYCLE.indexOf(current);
  return THEME_CYCLE[(index + 1) % THEME_CYCLE.length] ?? 'system';
}

/**
 * Re-read the persisted preference and re-apply it. Used by the test suite to
 * reset the module-level store between cases; harmless in production.
 */
export function resetTheme(): void {
  preference = loadPreference();
  emit();
}
