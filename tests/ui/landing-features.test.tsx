import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FeaturesGrid } from '../../src/components/landing/FeaturesGrid';
import { TOOLS, TOOL_CATEGORIES } from '../../src/lib/tools';

/**
 * FeaturesGrid is fully data-driven from the shared tool catalog, so these
 * tests double as a landing/catalog contract check: whatever lands in
 * `TOOLS` must render with its name, description, category and icon.
 */

describe('FeaturesGrid', () => {
  let consoleErrorSpy: MockInstance;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('renders the section heading exactly once as an h2 with the exact copy', () => {
    const { container } = render(<FeaturesGrid />);
    const h2s = screen.getAllByRole('heading', { level: 2 });
    expect(h2s).toHaveLength(1);
    expect(h2s[0]).toHaveTextContent('Every PDF tool, zero uploads');
    expect(container.querySelector('section#features')).not.toBeNull();
    expect(screen.getByText('Everything in one studio')).toBeInTheDocument();
  });

  it('renders one labelled article per catalog tool with matching data-tool-id', () => {
    const { container } = render(<FeaturesGrid />);
    const articles = container.querySelectorAll('article[data-tool-id]');
    expect(articles).toHaveLength(TOOLS.length);
    for (const tool of TOOLS) {
      expect(
        container.querySelector(`article[data-tool-id="${tool.id}"]`),
      ).not.toBeNull();
    }
  });

  it('exposes every tool name as its accessible name and as an h3 card title', () => {
    render(<FeaturesGrid />);
    for (const tool of TOOLS) {
      const card = screen.getByRole('article', { name: tool.name });
      expect(card).toBeInTheDocument();
      const title = screen.getByRole('heading', { level: 3, name: tool.name });
      expect(title).toBeInTheDocument();
      expect(card).toContainElement(title);
    }
  });

  it('presents every catalog description verbatim', () => {
    render(<FeaturesGrid />);
    for (const tool of TOOLS) {
      expect(screen.getByText(tool.description)).toBeInTheDocument();
    }
  });

  it('tags each card with a category chip covering every distinct catalog category', () => {
    const { container } = render(<FeaturesGrid />);
    const chips = container.querySelectorAll('article span');
    expect(chips).toHaveLength(TOOLS.length);
    for (const category of new Set(TOOL_CATEGORIES)) {
      expect(screen.getAllByText(category).length).toBeGreaterThanOrEqual(1);
    }
  });

  it('lays the grid out responsively (2-up on small screens, 3-up on large)', () => {
    const { container } = render(<FeaturesGrid />);
    const grid = container.querySelector('#features .grid');
    expect(grid).not.toBeNull();
    expect(grid!.classList.contains('sm:grid-cols-2')).toBe(true);
    expect(grid!.classList.contains('lg:grid-cols-3')).toBe(true);
  });

  it('shows exactly one decorative icon inside an M3 badge on every card', () => {
    const { container } = render(<FeaturesGrid />);
    const icons = container.querySelectorAll('article svg');
    expect(icons).toHaveLength(TOOLS.length);
    for (const icon of icons) {
      // Each icon sits inside the primary-container icon badge...
      const badge = icon.closest('div');
      expect(badge?.classList.contains('bg-primary-container')).toBe(true);
      // ...and is hidden from assistive tech (the card name carries meaning).
      expect(icon.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('closes with the exact zero-friction bottom note', () => {
    render(<FeaturesGrid />);
    expect(
      screen.getByText('No file limits. No page limits. No sign-up.'),
    ).toBeInTheDocument();
  });

  it('renders the full grid without logging any React errors', () => {
    render(<FeaturesGrid />);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });
});
