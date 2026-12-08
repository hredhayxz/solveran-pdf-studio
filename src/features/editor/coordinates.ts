import type { EditorPage, Point } from './types';

/**
 * Coordinate conversions between screen/canvas space and UN-ROTATED PDF
 * page space (points, origin bottom-left — the space pdf-lib draws in).
 *
 * All mapping matches pdf.js viewport transforms exactly (verified
 * numerically against getViewport().transform):
 *
 *   page → canvas px (scale s), canvas origin TOP-left, y-down:
 *     T=0:   ( x·s        , (H − y)·s      )   canvas W×H
 *     T=90:  ( y·s        ,  x·s           )   canvas H×W
 *     T=180: ( (W − x)·s  , (H − y)·s      )   canvas W×H
 *     T=270: ( (H − y)·s  , (W − x)·s      )   canvas H×W
 *
 * `dims` must be the UN-ROTATED page size (W×H) and `rotation` the TOTAL
 * rotation (intrinsic /Rotate + user extra) — see deriveUnrotatedDims().
 */

export interface PageDims {
  width: number;
  height: number;
}

/**
 * pdf.js reports rotation-adjusted dims (a /Rotate-90 page measures
 * H×W at scale 1). Editor math needs the UN-ROTATED size, so swap back
 * whenever the intrinsic rotation is a quarter turn.
 */
export function deriveUnrotatedDims(
  rotatedDims: PageDims,
  intrinsicRotation: number,
): PageDims {
  return intrinsicRotation % 180 === 90
    ? { width: rotatedDims.height, height: rotatedDims.width }
    : { width: rotatedDims.width, height: rotatedDims.height };
}

/** Effective rendered size of a page at a zoom factor. */
export function renderedSize(dims: PageDims, rotation: number, zoom: number): PageDims {
  const swap = rotation % 180 === 90;
  const w = (swap ? dims.height : dims.width) * zoom;
  const h = (swap ? dims.width : dims.height) * zoom;
  return { width: w, height: h };
}

/** Page point → canvas px (top-left origin), pdf.js viewport convention. */
export function pagePointToCanvas(
  point: Point,
  dims: PageDims,
  rotation: number,
  scale: number,
): Point {
  const { width: W, height: H } = dims;
  const x = point.x;
  const y = point.y;
  switch (((rotation % 360) + 360) % 360) {
    case 90:
      return { x: y * scale, y: x * scale };
    case 180:
      return { x: (W - x) * scale, y: (H - y) * scale };
    case 270:
      return { x: (H - y) * scale, y: (W - x) * scale };
    case 0:
    default:
      return { x: x * scale, y: (H - y) * scale };
  }
}

/** Canvas px (top-left origin) → page point. Exact inverse. */
export function canvasPointToPage(
  canvasPoint: Point,
  dims: PageDims,
  rotation: number,
  scale: number,
): Point {
  const { width: W, height: H } = dims;
  const cx = canvasPoint.x / scale;
  const cy = canvasPoint.y / scale;
  switch (((rotation % 360) + 360) % 360) {
    case 90:
      return { x: cy, y: cx };
    case 180:
      return { x: W - cx, y: H - cy };
    case 270:
      return { x: W - cy, y: H - cx };
    case 0:
    default:
      return { x: cx, y: H - cy };
  }
}

/** Screen point (CSS px, top-left) → un-rotated page point. */
export function screenToPage(
  point: Point,
  dims: PageDims,
  rotation: number,
  zoom: number,
): Point {
  return canvasPointToPage(point, dims, rotation, zoom);
}

/** Un-rotated page point → screen point (CSS px, top-left). */
export function pageToScreen(
  point: Point,
  dims: PageDims,
  rotation: number,
  zoom: number,
): Point {
  return pagePointToCanvas(point, dims, rotation, zoom);
}

/**
 * Normalized rectangle from two corner points (any drag direction).
 * Coordinates stay in page space.
 */
export function normalizeRect(a: Point, b: Point): { x: number; y: number; width: number; height: number } {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

/**
 * Map a page-space rectangle to its canvas-px bounding box under rotation —
 * used by the redaction rasterizer to paint black boxes exactly where the
 * user drew them, on any rotated page.
 */
export function rectToCanvasBox(
  rect: { x: number; y: number; width: number; height: number },
  dims: PageDims,
  rotation: number,
  scale: number,
): { x: number; y: number; width: number; height: number } {
  const corners: Point[] = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height },
    { x: rect.x, y: rect.y + rect.height },
  ].map((corner) => pagePointToCanvas(corner, dims, rotation, scale));
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
}

export function pageRotation(page: EditorPage): number {
  return page.rotation;
}
