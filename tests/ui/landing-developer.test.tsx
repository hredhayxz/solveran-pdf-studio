import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DeveloperSection } from '../../src/components/landing/DeveloperSection';
import { Footer } from '../../src/components/landing/Footer';
import { TOOL_CATEGORIES } from '../../src/lib/tools';
import { resetTheme } from '../../src/lib/theme';
import { setSystemPrefersDark } from '../setup';

describe('DeveloperSection', () => {
  beforeEach(() => {
    window.localStorage.clear();
    setSystemPrefersDark(false);
    resetTheme();
  });

  it('introduces the developer with name, handle, and role', () => {
    render(<DeveloperSection />);
    expect(screen.getByRole('heading', { name: 'Built by a privacy-first engineer' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Md Alhaz Mondal Hredhay' })).toBeInTheDocument();
    expect(screen.getByText(/@hredhayxz/)).toBeInTheDocument();
    expect(screen.getByText(/Founder of/)).toBeInTheDocument();
  });

  it('mentions the Solveran products behind the studio', () => {
    render(<DeveloperSection />);
    expect(screen.getByText(/Solveran Pulse/)).toBeInTheDocument();
    expect(screen.getByText(/Solveran PDF Studio/)).toBeInTheDocument();
  });

  it('links to solveran.com and the GitHub profile with safe attributes', () => {
    render(<DeveloperSection />);
    const site = screen.getByRole('link', { name: 'Solveran website' });
    expect(site).toHaveAttribute('href', 'https://solveran.com');
    expect(site).toHaveAttribute('target', '_blank');
    expect(site).toHaveAttribute('rel', expect.stringContaining('noopener'));

    const github = screen.getByRole('link', { name: 'GitHub profile of hredhayxz' });
    expect(github).toHaveAttribute('href', 'https://github.com/hredhayxz');
    expect(github).toHaveAttribute('target', '_blank');
    expect(github).toHaveAttribute('rel', expect.stringContaining('noreferrer'));
  });

  it('logs no console errors', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<DeveloperSection />);
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

describe('Footer', () => {
  beforeEach(() => {
    window.localStorage.clear();
    setSystemPrefersDark(false);
    resetTheme();
  });

  it('renders the brand block, tagline, and copyright', () => {
    render(<Footer />);
    expect(screen.getByText('Solveran PDF Studio')).toBeInTheDocument();
    expect(screen.getByText('Private PDF tools, right in your browser.')).toBeInTheDocument();
    expect(screen.getByText('© 2026 Solveran')).toBeInTheDocument();
  });

  it('links every tool category to the features grid', () => {
    render(<Footer />);
    const nav = screen.getByRole('navigation', { name: 'Tool categories' });
    const links = Array.from(nav.querySelectorAll('a'));
    expect(links).toHaveLength(TOOL_CATEGORIES.length);
    for (const link of links) {
      expect(link).toHaveAttribute('href', '#features');
    }
  });

  it('links the privacy promise to the privacy section', () => {
    render(<Footer />);
    expect(screen.getByRole('link', { name: 'Privacy promise' })).toHaveAttribute('href', '#privacy');
  });

  it('documents the keyboard shortcuts that arrive with the editor', () => {
    render(<Footer />);
    const summary = screen.getByText('Keyboard shortcuts');
    expect(summary).toBeInTheDocument();
    const details = summary.closest('details');
    expect(details).not.toBeNull();
    const text = details?.textContent ?? '';
    for (const keys of ['Ctrl/⌘ + O', 'Ctrl/⌘ + Z', 'Ctrl/⌘ + Y', 'Ctrl/⌘ + S']) {
      expect(text).toContain(keys);
    }
    expect(text).toContain('Shortcuts activate with the editor workspace.');
  });

  it('shows the privacy summary line and a Solveran link', () => {
    render(<Footer />);
    expect(screen.getByText('100% client-side · No tracking · No uploads')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Solveran website' }).length).toBeGreaterThanOrEqual(1);
  });

  describe('theme switcher', () => {
    it('renders the segmented control with system active by default', () => {
      render(<Footer />);
      const group = screen.getByRole('group', { name: 'Theme preference' });
      const buttons = Array.from(group.querySelectorAll('button'));
      expect(buttons.map((b) => b.textContent)).toEqual(['System', 'Light', 'Dark']);
      expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
      expect(buttons[1]).toHaveAttribute('aria-pressed', 'false');
      expect(buttons[2]).toHaveAttribute('aria-pressed', 'false');
    });

    it('applies Light and updates pressed state without the dark class', () => {
      render(<Footer />);
      const light = screen.getByRole('button', { name: 'Light' });
      fireEvent.click(light);
      expect(light).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'false');
      expect(document.documentElement.classList.contains('dark')).toBe(false);
      expect(window.localStorage.getItem('solveran-theme')).toBe('light');
    });

    it('applies Dark and adds the dark class', () => {
      render(<Footer />);
      fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
      expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(window.localStorage.getItem('solveran-theme')).toBe('dark');
    });

    it('returns to system tracking when System is re-selected', () => {
      render(<Footer />);
      fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
      fireEvent.click(screen.getByRole('button', { name: 'System' }));
      expect(screen.getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'true');
      expect(document.documentElement.classList.contains('dark')).toBe(false);
    });
  });

  it('logs no console errors', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<Footer />);
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
