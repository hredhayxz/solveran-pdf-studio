import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  THEME_STORAGE_KEY,
  THEME_CYCLE,
  getThemeSnapshot,
  initTheme,
  nextThemePreference,
  resetTheme,
  setThemePreference,
  subscribeToTheme,
} from '../../src/lib/theme';
import { setSystemPrefersDark } from '../setup';

describe('theme controller', () => {
  beforeEach(() => {
    window.localStorage.clear();
    setSystemPrefersDark(false);
    resetTheme();
    // jsdom's head is empty; mirror the real index.html meta tag.
    if (!document.querySelector('meta[name="theme-color"]')) {
      const meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      meta.setAttribute('content', '#ffffff');
      document.head.appendChild(meta);
    }
  });

  it('defaults to Light for a first-time visitor', () => {
    const snapshot = getThemeSnapshot();
    expect(snapshot.preference).toBe('light');
    expect(snapshot.isDark).toBe(false);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('resolves system+dark OS setting to the dark theme class', () => {
    setSystemPrefersDark(true);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'system');
    resetTheme();
    expect(getThemeSnapshot()).toMatchObject({ preference: 'system', isDark: true });
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('persists an explicit light preference and removes the dark class', () => {
    setSystemPrefersDark(true);
    setThemePreference('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(getThemeSnapshot()).toMatchObject({ preference: 'light', isDark: false });
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  it('persists an explicit dark preference and applies the dark class', () => {
    setThemePreference('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('live-tracks OS scheme changes only while preference is system', () => {
    setThemePreference('system');
    setSystemPrefersDark(true);
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    setThemePreference('light');
    setSystemPrefersDark(false);
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    setSystemPrefersDark(true);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('rejects invalid preference values as a no-op', () => {
    const before = getThemeSnapshot();
    setThemePreference('purple' as never);
    expect(getThemeSnapshot()).toBe(before);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('treats a same-value set as a no-op (stable snapshot identity)', () => {
    setThemePreference('dark');
    const before = getThemeSnapshot();
    setThemePreference('dark');
    expect(getThemeSnapshot()).toBe(before);
  });

  it('restores the persisted preference on init/reset', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    const snapshot = initTheme();
    expect(snapshot.preference).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('cycles system → light → dark → system', () => {
    expect(nextThemePreference('system')).toBe('light');
    expect(nextThemePreference('light')).toBe('dark');
    expect(nextThemePreference('dark')).toBe('system');
    expect(THEME_CYCLE).toEqual(['system', 'light', 'dark']);
  });

  it('notifies subscribers on change and stops after unsubscribe', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToTheme(listener);
    setThemePreference('dark');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    setThemePreference('light');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('falls back to light when the stored value is corrupt', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    resetTheme();
    expect(getThemeSnapshot().preference).toBe('light');
  });

  it('syncs the mobile browser-chrome color (meta theme-color) with the effective theme', () => {
    const meta = document.querySelector('meta[name="theme-color"]');
    expect(meta).not.toBeNull();
    setThemePreference('dark');
    expect(meta?.getAttribute('content')).toBe('#131314');
    setThemePreference('light');
    expect(meta?.getAttribute('content')).toBe('#ffffff');
    setThemePreference('system');
    expect(meta?.getAttribute('content')).toBe('#ffffff');
  });

  it('follows theme changes written by other tabs via the storage event', () => {
    setThemePreference('light');
    // Simulate the other tab having already written its choice to storage.
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    window.dispatchEvent(
      new StorageEvent('storage', { key: THEME_STORAGE_KEY, newValue: 'dark' }),
    );
    expect(getThemeSnapshot().preference).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('ignores storage events for unrelated keys', () => {
    setThemePreference('light');
    window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated', newValue: 'dark' }));
    expect(getThemeSnapshot().preference).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });
});
