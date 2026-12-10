import { describe, it, expect } from 'vitest';
import {
  canvasPointToPage,
  deriveUnrotatedDims,
  normalizeRect,
  pagePointToCanvas,
  pageToScreen,
  rectToCanvasBox,
  renderedSize,
  screenToPage,
} from '../../src/features/editor/coordinates';

/**
 * Numeric pins derived INDEPENDENTLY from the pdf.js viewport transform
 * (getViewport().transform) — not from the code under test. A4 page:
 * W = 595.28, H = 841.89 (un-rotated). These catch the class of rotation
 * transposition bugs that self-referential round-trip tests cannot.
 */
const A4 = { width: 595.28, height: 841.89 };
const close = (a: number, b: number) => Math.abs(a - b) < 0.01;
const expectPoint = (point: { x: number; y: number }, x: number, y: number) => {
  expect(close(point.x, x)).toBe(true);
  expect(close(point.y, y)).toBe(true);
};

describe('pagePointToCanvas (pdf.js viewport convention)', () => {
  it('T=0: (100,700) → (100, 141.89)', () => {
    expectPoint(pagePointToCanvas({ x: 100, y: 700 }, A4, 0, 1), 100, 141.89);
  });

  it('T=90: page (213,100) renders at canvas (100,213) — pdf.js-verified', () => {
    expectPoint(pagePointToCanvas({ x: 213, y: 100 }, A4, 90, 1), 100, 213);
  });

  it('T=180: (100,700) → (495.28, 700)', () => {
    // pdf.js transform for 180° is [-1,0,0,1,W,0]: x mirrors, y does NOT.
    expectPoint(pagePointToCanvas({ x: 100, y: 700 }, A4, 180, 1), 495.28, 700);
  });

  it('T=270: (100,700) → (141.89, 495.28)', () => {
    expectPoint(pagePointToCanvas({ x: 100, y: 700 }, A4, 270, 1), 141.89, 495.28);
  });

  it('scales linearly (scale 2 doubles canvas positions)', () => {
    expectPoint(pagePointToCanvas({ x: 213, y: 100 }, A4, 90, 2), 200, 426);
  });
});

describe('canvasPointToPage (exact inverse, verified against pdf.js)', () => {
  it('T=90: canvas (100,213) → page (213,100)', () => {
    expectPoint(canvasPointToPage({ x: 100, y: 213 }, A4, 90, 1), 213, 100);
  });

  it('T=270: canvas (141.89, 495.28) → page (100,700)', () => {
    expectPoint(canvasPointToPage({ x: 141.89, y: 495.28 }, A4, 270, 1), 100, 700);
  });

  it('every rotation is an exact involution on sampled points', () => {
    for (const rotation of [0, 90, 180, 270]) {
      for (const p of [
        { x: 0, y: 0 },
        { x: A4.width, y: A4.height },
        { x: 123.4, y: 567.8 },
        { x: A4.width / 2, y: A4.height / 2 },
      ]) {
        const screen = pageToScreen(p, A4, rotation, 1);
        const back = screenToPage(screen, A4, rotation, 1);
        expectPoint(back, p.x, p.y);
      }
    }
  });

  it('maps rotated-page corners INSIDE the swapped canvas bounds (no off-canvas)', () => {
    // Regression pin: the old mapping sent page top-left off-canvas at T=90.
    for (const rotation of [0, 90, 180, 270]) {
      const rendered = renderedSize(A4, rotation, 1);
      for (const corner of [
        { x: 0, y: 0 },
        { x: A4.width, y: A4.height },
      ]) {
        const screen = pageToScreen(corner, A4, rotation, 1);
        expect(screen.x).toBeGreaterThanOrEqual(-0.01);
        expect(screen.y).toBeGreaterThanOrEqual(-0.01);
        expect(screen.x).toBeLessThanOrEqual(rendered.width + 0.01);
        expect(screen.y).toBeLessThanOrEqual(rendered.height + 0.01);
      }
    }
  });
});

describe('renderedSize + deriveUnrotatedDims', () => {
  it('swaps dims at 90/270 total rotation', () => {
    const size = renderedSize(A4, 90, 2);
    expect(close(size.width, 841.89 * 2)).toBe(true);
    expect(close(size.height, 595.28 * 2)).toBe(true);
    const upright = renderedSize(A4, 180, 1);
    expect(close(upright.width, A4.width)).toBe(true);
  });

  it('un-rotates pdf.js-reported dims for intrinsic /Rotate pages', () => {
    // A /Rotate-90 A4 page reports 841.89 × 595.28 at scale 1:
    const unrotated = deriveUnrotatedDims({ width: 841.89, height: 595.28 }, 90);
    expect(close(unrotated.width, 595.28)).toBe(true);
    expect(close(unrotated.height, 841.89)).toBe(true);
    const untouched = deriveUnrotatedDims({ width: 595.28, height: 841.89 }, 0);
    expect(close(untouched.width, 595.28)).toBe(true);
  });
});

describe('rectToCanvasBox (redaction rasterizer mapping)', () => {
  it('T=90: box (100,700,50,20) → canvas box at (1400,200) 40×100 at scale 2', () => {
    const box = rectToCanvasBox({ x: 100, y: 700, width: 50, height: 20 }, A4, 90, 2);
    expect(close(box.x, 1400)).toBe(true);
    expect(close(box.y, 200)).toBe(true);
    expect(close(box.width, 40)).toBe(true);
    expect(close(box.height, 100)).toBe(true);
  });

  it('T=0 is the plain scaled rectangle', () => {
    const box = rectToCanvasBox({ x: 100, y: 700, width: 50, height: 20 }, A4, 0, 2);
    expect(close(box.x, 200)).toBe(true);
    // Canvas y is top-down: the page-space TOP edge (y=720) maps to the
    // smallest canvas y (2·841.89 − 2·720 = 243.78).
    expect(close(box.y, 243.78)).toBe(true);
    expect(close(box.width, 100)).toBe(true);
    expect(close(box.height, 40)).toBe(true);
  });
});

describe('normalizeRect', () => {
  it('normalizes any drag direction', () => {
    const rect = normalizeRect({ x: 100, y: 200 }, { x: 40, y: 150 });
    expect(rect).toEqual({ x: 40, y: 150, width: 60, height: 50 });
  });
});
