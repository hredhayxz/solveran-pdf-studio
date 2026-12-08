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

  it('shows the zero-upload privacy promise as trust pills', () => {
    render(<App />);
    expect(screen.getByText('Zero Uploads')).toBeInTheDocument();
    expect(screen.getByText('100% Offline PWA')).toBeInTheDocument();
    expect(screen.getByText('Unlimited Pages')).toBeInTheDocument();
  });

  it('communicates the milestone status in the placeholder body', () => {
    render(<App />);
    expect(screen.getByText(/Bootstrap milestone complete/i)).toBeInTheDocument();
  });

  it('provides a theme toggle that cycles system → light → dark with exact labels', () => {
    render(<App />);
    const toggle = screen.getByRole('button', { name: /theme/i });

    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(toggle.getAttribute('aria-label')).toBe(THEME_LABELS.system);

    fireEvent.click(toggle); // system -> light
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(toggle.getAttribute('aria-label')).toBe(THEME_LABELS.light);

    fireEvent.click(toggle); // light -> dark
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(toggle.getAttribute('aria-label')).toBe(THEME_LABELS.dark);

    fireEvent.click(toggle); // dark -> system
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(toggle.getAttribute('aria-label')).toBe(THEME_LABELS.system);
  });

  it('persists the toggled theme across the mock reload', () => {
    render(<App />);
    const toggle = screen.getByRole('button', { name: /theme/i });
    fireEvent.click(toggle);
    fireEvent.click(toggle); // now dark
    expect(window.localStorage.getItem('solveran-theme')).toBe('dark');
  });

  it('renders the install button in the header actions', () => {
    render(<App />);
    expect(screen.getByRole('button', { name: /install app/i })).toBeInTheDocument();
  });
});
