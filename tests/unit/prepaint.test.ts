import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { THEME_STORAGE_KEY, resetTheme } from '../../src/lib/theme';
import { setSystemPrefersDark } from '../setup';

/**
 * Dark-mode flash guard: the pre-paint theme script in index.html must be
 * synchronous, must run BEFORE the app module script, share the storage key
 * with the theme controller, and — most importantly — actually WORK, which
 * these tests verify by executing the real inline script in jsdom.
 */
const indexHtml = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
const scriptMatch = indexHtml.match(/<script>\s*([\s\S]*?)<\/script>/);
const scriptBody = scriptMatch?.[1] ?? '';

function runPrePaintScript(): void {
  expect(scriptBody, 'inline pre-paint script must exist').not.toBe('');
  // Execute the exact shipped script against the live jsdom document.
  window.eval(scriptBody);
}

describe('pre-paint theme script', () => {
  beforeEach(() => {
    window.localStorage.clear();
    setSystemPrefersDark(false);
    resetTheme();
    // The jsdom document has an empty <head>; give it the meta the real
    // index.html ships so the script's browser-chrome sync has a target.
    document.head.innerHTML = '<meta name="theme-color" content="#ffffff" />';
  });

  it('is a synchronous classic script placed before the app module', () => {
    expect(scriptMatch).not.toBeNull();
    expect(scriptMatch?.[0]).not.toContain('type="module"');
    const scriptIndex = indexHtml.indexOf(scriptBody);
    const moduleIndex = indexHtml.indexOf('src="/src/main.tsx"');
    expect(scriptIndex).toBeGreaterThanOrEqual(0);
    expect(moduleIndex).toBeGreaterThan(scriptIndex);
  });

  it('shares its storage key with the theme controller', () => {
    expect(scriptBody).toContain(THEME_STORAGE_KEY);
    expect(scriptBody).toContain("localStorage.getItem(");
  });

  it('applies a persisted dark preference before first paint', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    runPrePaintScript();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('keeps light theme and browser chrome in sync, even when OS prefers dark', () => {
    setSystemPrefersDark(true);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
    runPrePaintScript();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(
      document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
    ).toBe('#ffffff');
  });

  it('resolves the system scheme and colors the mobile browser chrome to match', () => {
    // Light is the first-visit default, so opt into System explicitly here.
    window.localStorage.setItem('solveran-theme', 'system');
    setSystemPrefersDark(true);
    runPrePaintScript();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(
      document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
    ).toBe('#131314');

    setSystemPrefersDark(false);
    runPrePaintScript();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(
      document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
    ).toBe('#ffffff');
  });

  it('fails safe to the light theme when storage access throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage denied');
    });
    expect(() => runPrePaintScript()).not.toThrow();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('ships exactly one theme-color meta driven by the script (no media-scoped dupes)', () => {
    const metas = indexHtml.match(/<meta name="theme-color"[^>]*>/g) ?? [];
    expect(metas).toHaveLength(1);
    expect(metas[0]).not.toContain('media=');
  });
});
