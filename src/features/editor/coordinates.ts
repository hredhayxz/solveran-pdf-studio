import type { EditorPage } from './types';

/**
 * Editor-side coordinate helpers. The rotation/zoom math itself lives in
 * `src/lib/pdf/coordinates.ts` so the OCR searchable-layer builder can use
 * exactly the same mapping without depending on the editor feature.
 */
export {
  deriveUnrotatedDims,
  renderedSize,
  pagePointToCanvas,
  canvasPointToPage,
  screenToPage,
  pageToScreen,
  normalizeRect,
  rectToCanvasBox,
} from '../../lib/pdf/coordinates';
export type { PageDims } from '../../lib/pdf/coordinates';

export function pageRotation(page: EditorPage): number {
  return page.rotation;
}
