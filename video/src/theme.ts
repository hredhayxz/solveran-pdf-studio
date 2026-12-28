/**
 * Exact Material Design 3 brand tokens ported from src/styles/tokens.css.
 */
export const M3 = {
  light: {
    surface: '#ffffff',
    surfaceLow: '#f8fafd',
    surfaceContainer: '#f0f4f9',
    surfaceHigh: '#e9eef6',
    onSurface: '#1f1f1f',
    onSurfaceVariant: '#444746',
    outlineVariant: '#dadce0',
    primary: '#0b57d0',
    primaryBright: '#4c8dff',
    primaryContainer: '#d3e3fd',
    onPrimaryContainer: '#041e49',
    secondary: '#00639b',
    secondaryContainer: '#c2e7ff',
    onSecondaryContainer: '#004a77',
    error: '#b3261e',
    errorContainer: '#f9dedc',
  },
  dark: {
    bgDeep: '#050c1a',
    bgNavy: '#081633',
    surface: '#131314',
    surfaceContainer: '#1e1f20',
    surfaceHigh: '#26282a',
    onSurface: '#e3e3e3',
    onSurfaceVariant: '#c4c7c5',
    primary: '#a8c7fa',
    primaryContainer: '#0842a0',
    cyanAccent: '#38bdf8',
    emerald: '#34d399',
    crimson: '#f87171',
  },
  fonts: {
    bengali:
      '"Kohinoor Bangla", "Kalpurush", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Kohinoor Bangla", "Kalpurush", sans-serif',
    mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  },
} as const;
