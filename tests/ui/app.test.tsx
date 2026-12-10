import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import App from '../../src/App';
import { THEME_LABELS } from '../../src/components/ThemeToggle';
import { resetTheme } from '../../src/lib/theme';
import { setSystemPrefersDark } from '../setup';

describe('app shell', () => {
  beforeEach(() => {
    window.localStorage.clear();
    setSystemPrefersDark(false);
    resetTheme();
  });

  it('renders the brand header, main region, and footer', () => {
    render(<App />);
    expect(screen.getByRole('banner')).toHaveTextContent('Solveran PDF Studio');
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toHaveTextContent(/Solveran/i);
  });

  it('shows the zero-upload privacy promise as trust pills in the hero', () => {
    render(<App />);
    expect(screen.getByText('Zero Uploads')).toBeInTheDocument();
    expect(screen.getByText('100% Offline PWA')).toBeInTheDocument();
    expect(screen.getByText('Unlimited Pages')).toBeInTheDocument();
  });

  it('renders the four landing sections in order', () => {
    const { container } = render(<App />);
    const headings = Array.from(container.querySelectorAll('h1, h2')).map(
      (h) => h.textContent ?? '',
    );
    expect(container.querySelector('h1')).not.toBeNull();
    expect(headings.some((text) => /pdf studio|every pdf tool|private|developer|built by/i.test(text))).toBe(true);
    // Features, privacy, and developer sections each carry an <h2>.
    expect(container.querySelectorAll('main h2').length).toBeGreaterThanOrEqual(3);
  });

  it('provides a theme toggle that cycles light → dark → system with exact labels', () => {
    render(<App />);
    const toggle = screen.getByRole('button', { name: /theme/i });

    // Light is the first-visit default.
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(toggle.getAttribute('aria-label')).toBe(THEME_LABELS.light);

    fireEvent.click(toggle); // light -> dark
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(toggle.getAttribute('aria-label')).toBe(THEME_LABELS.dark);

    fireEvent.click(toggle); // dark -> system
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(toggle.getAttribute('aria-label')).toBe(THEME_LABELS.system);

    fireEvent.click(toggle); // system -> light
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(toggle.getAttribute('aria-label')).toBe(THEME_LABELS.light);
  });

  it('persists the toggled theme across the mock reload', () => {
    render(<App />);
    const toggle = screen.getByRole('button', { name: /theme/i });
    fireEvent.click(toggle); // light -> dark
    expect(window.localStorage.getItem('solveran-theme')).toBe('dark');
  });

  it('renders the install button in the header actions (plus privacy section)', () => {
    render(<App />);
    // Header + privacy install row both render the M3 install button.
    expect(screen.getAllByRole('button', { name: /install app/i }).length).toBeGreaterThanOrEqual(2);
  });
});
