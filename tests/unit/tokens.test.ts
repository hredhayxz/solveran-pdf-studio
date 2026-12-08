import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Vitest stubs CSS imports (css:false), so read the token source directly.
const tokensCss = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');

/**
 * The M3 token contract: every semantic role must exist in BOTH themes so a
 * component can never reference a variable that silently vanishes in dark
 * mode.
 */

const REQUIRED_COLOR_TOKENS = [
  '--md-sys-surface',
  '--md-sys-surface-dim',
  '--md-sys-surface-bright',
  '--md-sys-surface-container-lowest',
  '--md-sys-surface-container-low',
  '--md-sys-surface-container',
  '--md-sys-surface-container-high',
  '--md-sys-surface-container-highest',
  '--md-sys-on-surface',
  '--md-sys-on-surface-variant',
  '--md-sys-outline',
  '--md-sys-outline-variant',
  '--md-sys-primary',
  '--md-sys-on-primary',
  '--md-sys-primary-container',
  '--md-sys-on-primary-container',
  '--md-sys-secondary-container',
  '--md-sys-on-secondary-container',
  '--md-sys-tertiary-container',
  '--md-sys-on-tertiary-container',
  '--md-sys-error',
  '--md-sys-on-error',
  '--md-sys-error-container',
  '--md-sys-on-error-container',
  '--md-sys-inverse-surface',
  '--md-sys-inverse-on-surface',
  '--md-sys-inverse-primary',
  '--md-sys-scrim',
] as const;

/** Theme-independent tokens live at :root only. */
const REQUIRED_STATIC_TOKENS = [
  '--md-shape-xs',
  '--md-shape-sm',
  '--md-shape-md',
  '--md-shape-lg',
  '--md-shape-xl',
  '--md-shape-xxl',
  '--md-ease-emphasized',
  '--md-ease-emphasized-accel',
  '--md-ease-emphasized-decel',
] as const;

function extractBlock(css: string, selector: RegExp): string {
  const match = css.match(selector);
  if (!match) throw new Error(`Block matching ${selector} not found in tokens.css`);
  return match[0];
}

describe('M3 design tokens', () => {
  const lightBlock = extractBlock(tokensCss, /:root\s*\{[^}]*\}/);
  const darkBlock = extractBlock(tokensCss, /\.dark\s*\{[^}]*\}/);

  it.each(REQUIRED_COLOR_TOKENS)('%s is defined in both light and dark themes', (token) => {
    expect(lightBlock).toContain(token);
    expect(darkBlock).toContain(token);
  });

  it.each(REQUIRED_STATIC_TOKENS)('%s is defined at the root scope', (token) => {
    expect(lightBlock).toContain(token);
  });

  it('uses the specified Google scheme values from the spec', () => {
    expect(lightBlock).toContain('--md-sys-surface: #ffffff');
    expect(lightBlock).toContain('--md-sys-primary: #0b57d0');
    expect(lightBlock).toContain('--md-sys-outline-variant: #dadce0');
    expect(darkBlock).toContain('--md-sys-surface: #131314');
    expect(darkBlock).toContain('--md-sys-surface-container: #1e1f20');
    expect(darkBlock).toContain('--md-sys-primary: #a8c7fa');
    expect(darkBlock).toContain('--md-sys-outline-variant: #444746');
    expect(lightBlock).toContain('--md-sys-on-surface: #1f1f1f');
    expect(darkBlock).toContain('--md-sys-on-surface: #e3e3e3');
  });

  it('maps semantic roles into Tailwind via @theme inline', () => {
    expect(tokensCss).toContain('@theme inline');
    expect(tokensCss).toContain('--color-surface: var(--md-sys-surface)');
    expect(tokensCss).toContain('--color-primary: var(--md-sys-primary)');
    expect(tokensCss).toContain('--color-outline-variant: var(--md-sys-outline-variant)');
    expect(tokensCss).toContain('--color-on-surface-variant: var(--md-sys-on-surface-variant)');
  });

  it('registers the manual .dark variant for class-based switching', () => {
    expect(tokensCss).toContain('@custom-variant dark');
  });

  it('uses the M3 emphasized easing curve from the spec', () => {
    expect(tokensCss).toContain('cubic-bezier(0.2, 0, 0, 1)');
  });
});
