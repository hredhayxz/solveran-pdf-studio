// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EditorToolbar } from '../../src/features/editor/EditorToolbar';
import { ThumbnailRail } from '../../src/features/editor/ThumbnailRail';
import { Icon, ICON_GLYPHS } from '../../src/components/icons';
import { resetEditorStore } from '../../src/features/editor/store';
import { resetSignatureVault } from '../../src/features/editor/signatureVault';
import type { IconName } from '../../src/components/icons';

/**
 * The toolbar shipped once with eight tools sharing icons (Highlight≡Draw,
 * Ellipse≡Rectangle≡Text field, Line≡Arrow≡Add link, Checkbox≡Select) and
 * semantically wrong glyphs for Whiteout/Redact/Stamp/Comment — the rail was
 * unreadable. These tests pin the fix: one distinct glyph per tool, and every
 * catalog name resolving to a real glyph instead of the silent `code` fallback.
 */

/** Glyph path rendered by a button, keyed by its accessible name. */
function toolbarGlyphs(): Map<string, string> {
  const map = new Map<string, string>();
  for (const button of screen.getAllByRole('button')) {
    const label = button.getAttribute('aria-label');
    const path = button.querySelector('path')?.getAttribute('d');
    if (label && path) map.set(label, path);
  }
  return map;
}

describe('editor icon catalogue', () => {
  beforeEach(() => {
    resetEditorStore();
    resetSignatureVault();
  });

  it('gives every tool and action its own distinct glyph', () => {
    render(<EditorToolbar />);
    const glyphs = toolbarGlyphs();
    expect(glyphs.size).toBeGreaterThanOrEqual(25);

    const byGlyph = new Map<string, string[]>();
    for (const [label, path] of glyphs) {
      byGlyph.set(path, [...(byGlyph.get(path) ?? []), label]);
    }
    const collisions = [...byGlyph.values()].filter((labels) => labels.length > 1);
    expect(collisions, `icons shared between: ${collisions.map((c) => c.join(' + ')).join('; ')}`)
      .toEqual([]);
  });

  it('never renders the generic fallback glyph for a known button', () => {
    render(<EditorToolbar />);
    const fallback = ICON_GLYPHS.code.d;
    const fallingBack = [...toolbarGlyphs()]
      .filter(([, path]) => path === fallback)
      .map(([label]) => label);
    expect(fallingBack, `fell back to the generic glyph: ${fallingBack.join(', ')}`).toEqual([]);
  });

  it('keeps the thumbnail-rail actions distinct from each other', () => {
    render(<ThumbnailRail />);
    // The rail needs a document to render its per-page action rows; without
    // one it only shows the two insert affordances, which must still differ.
    const blank = screen.getByRole('button', { name: 'Insert blank page' });
    const fromPdf = screen.getByLabelText('Insert pages from another PDF');
    const blankPath = blank.querySelector('path')?.getAttribute('d');
    const fromPdfPath = fromPdf.querySelector('path')?.getAttribute('d');
    expect(blankPath).toBeTruthy();
    expect(fromPdfPath).toBeTruthy();
    expect(blankPath).not.toBe(fromPdfPath);
  });

  it('resolves every icon name used by tool cards and chrome', () => {
    const used: IconName[] = [
      'edit', 'draw', 'signature', 'redact', 'form', 'image', 'lock-open', 'lock',
      'merge', 'compress', 'convert', 'ocr', 'shield', 'cloud-off', 'bolt',
      'install', 'github', 'upload', 'check', 'code', 'keyboard', 'link',
      'undo', 'redo', 'zoom-in', 'zoom-out', 'fit-width', 'rotate-left',
      'rotate-right', 'duplicate', 'trash', 'chevron-up', 'chevron-down',
      'note-add', 'library-add', 'close', 'download', 'pages', 'properties',
      'palette', 'tool-select', 'tool-text', 'tool-whiteout', 'tool-pen',
      'tool-highlighter', 'tool-rect', 'tool-ellipse', 'tool-arrow', 'tool-line',
      'tool-redact', 'tool-signature', 'tool-stamp', 'tool-image',
      'tool-comment', 'tool-link', 'tool-form-text', 'tool-form-check',
    ];
    for (const name of used) {
      expect(ICON_GLYPHS[name], `missing glyph: ${name}`).toBeDefined();
      expect(ICON_GLYPHS[name].d.length, `empty glyph: ${name}`).toBeGreaterThan(10);
    }
  });

  it('still falls back safely for an unknown name', () => {
    const { container } = render(<Icon name="definitely-not-an-icon" />);
    expect(container.querySelector('path')?.getAttribute('d')).toBe(ICON_GLYPHS.code.d);
  });

  it('declares the Material Symbols 960-unit viewBox on every glyph', () => {
    for (const [name, glyph] of Object.entries(ICON_GLYPHS)) {
      expect(glyph.viewBox, name).toMatch(/^-?\d+ -?\d+ \d+ \d+$/);
    }
  });
});
