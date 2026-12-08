import { useTheme, nextThemePreference, setThemePreference } from '../lib/theme';
import type { ThemePreference } from '../lib/theme';

/**
 * M3 icon toggle cycling System → Light → Dark. Uses `currentColor` state
 * layers per the M3 spec (no heavy shadows, hairline focus ring instead).
 */

const LABELS: Record<ThemePreference, string> = {
  system: 'Theme: following system — click for light',
  light: 'Theme: light — click for dark',
  dark: 'Theme: dark — click to follow system',
};

/** Exact per-state accessible labels (pinned by the UI test suite). */
export const THEME_LABELS: Record<ThemePreference, string> = LABELS;

function SystemIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
      <path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-5l1 2h-1l-1-2h-4l-1 2H8l1-2H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm1 2v8h14V7H5Z" />
    </svg>
  );
}

function LightIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
      <path d="M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0-7 1.7 3.1-1.9.05L12 2Zm0 20-1.7-3.1 1.9-.05L12 22Zm10-10-3.1 1.7v-1.9L22 12ZM2 12l3.1-1.7v1.9L2 12Zm16.24-6.24-.9 3.3-1.4-1.35 2.3-1.95ZM5.76 18.24l.9-3.3 1.4 1.35-2.3 1.95Zm12.48 0-3.3-.9 1.35-1.4 1.95 2.3ZM5.76 5.76l3.3.9-1.35 1.4-1.95-2.3Z" />
    </svg>
  );
}

function DarkIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
      <path d="M12.1 3a9 9 0 1 0 8.9 10.13A7.5 7.5 0 0 1 12.1 3Zm-1.9 2.2A9 9 0 0 0 19.6 15a7 7 0 1 1-9.4-9.8Z" />
    </svg>
  );
}

function ThemeGlyph({ preference }: { preference: ThemePreference }) {
  if (preference === 'light') return <LightIcon />;
  if (preference === 'dark') return <DarkIcon />;
  return <SystemIcon />;
}

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { preference } = useTheme();
  return (
    <button
      type="button"
      onClick={() => setThemePreference(nextThemePreference(preference))}
      aria-label={LABELS[preference]}
      title={LABELS[preference]}
      className={`m3-state inline-flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant transition-colors ease-emphasized hover:text-on-surface ${className}`}
    >
      <ThemeGlyph preference={preference} />
    </button>
  );
}
