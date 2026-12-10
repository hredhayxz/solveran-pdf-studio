import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FeaturesGrid } from '../../src/components/landing/FeaturesGrid';
import { TOOLS, TOOL_CATEGORIES } from '../../src/lib/tools';
import { TOOLBOX_BY_CATALOG_TOOL } from '../../src/features/tools/catalog';

/**
 * FeaturesGrid is fully data-driven from the shared tool catalog, so these
 * tests double as a landing/catalog contract check: whatever lands in
 * `TOOLS` must render with its name, description, category and icon.
 *
 * Cards whose tool has a toolbox screen are buttons that open that tool; the
 * editor-only tools stay presentational articles. Both shapes are covered
 * here so a card can never silently lose its affordance.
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

  it('renders exactly one card per catalog tool with matching data-tool-id', () => {
    const { container } = render(<FeaturesGrid />);
    const cards = container.querySelectorAll('[data-tool-id]');
    expect(cards).toHaveLength(TOOLS.length);
    for (const tool of TOOLS) {
      expect(container.querySelectorAll(`[data-tool-id="${tool.id}"]`)).toHaveLength(1);
    }
  });

  it('renders toolbox-backed cards as buttons and editor-only cards as articles', () => {
    const { container } = render(<FeaturesGrid />);
    for (const tool of TOOLS) {
      const card = container.querySelector(`[data-tool-id="${tool.id}"]`)!;
      const expectedTag = TOOLBOX_BY_CATALOG_TOOL[tool.id] ? 'BUTTON' : 'ARTICLE';
      expect(card.tagName, `${tool.id} should render a <${expectedTag.toLowerCase()}>`).toBe(
        expectedTag,
      );
    }
  });

  it('opens the matching toolbox tool when an actionable card is clicked', () => {
    const onOpenTool = vi.fn();
    render(<FeaturesGrid onOpenTool={onOpenTool} />);
    for (const tool of TOOLS) {
      const target = TOOLBOX_BY_CATALOG_TOOL[tool.id];
      if (!target) continue;
      fireEvent.click(screen.getByRole('button', { name: `Open the ${tool.name} tool` }));
      expect(onOpenTool).toHaveBeenCalledWith(target);
    }
  });

  it('shows a category chip on every card and covers every catalog category', () => {
    const { container } = render(<FeaturesGrid />);
    for (const tool of TOOLS) {
      const card = container.querySelector(`[data-tool-id="${tool.id}"]`)!;
      expect(card.textContent).toContain(tool.category);
    }
    for (const category of new Set(TOOL_CATEGORIES)) {
      expect(screen.getAllByText(category).length).toBeGreaterThanOrEqual(1);
    }
  });

  it('exposes every tool name as a heading inside its card', () => {
    const { container } = render(<FeaturesGrid />);
    for (const tool of TOOLS) {
      const card = container.querySelector(`[data-tool-id="${tool.id}"]`)!;
      const title = Array.from(card.querySelectorAll('h3')).find(
        (heading) => heading.textContent === tool.name,
      );
      expect(title, `${tool.id} missing <h3>`).toBeTruthy();
    }
  });

  it('presents every catalog description verbatim', () => {
    render(<FeaturesGrid />);
    for (const tool of TOOLS) {
      expect(screen.getByText(tool.description)).toBeInTheDocument();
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
    for (const tool of TOOLS) {
      const card = container.querySelector(`[data-tool-id="${tool.id}"]`)!;
      const icons = card.querySelectorAll('svg');
      expect(icons, `${tool.id} icon count`).toHaveLength(1);
      const icon = icons[0]!;
      const badge = icon.closest('div');
      expect(badge?.classList.contains('bg-primary-container')).toBe(true);
      // Hidden from assistive tech (the card name carries meaning).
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