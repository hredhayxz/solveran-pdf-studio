/**
 * Editor document model. Coordinates are in PDF page points (72/inch),
 * un-rotated page space (what pdf-lib draws in), so annotations survive
 * page rotations and map 1:1 onto the export.
 */

export type ToolId =
  | 'select'
  | 'text'
  | 'whiteout'
  | 'pen'
  | 'highlighter'
  | 'rect'
  | 'ellipse'
  | 'arrow'
  | 'line'
  | 'redact'
  | 'signature'
  | 'stamp'
  | 'image'
  | 'comment'
  | 'link'
  | 'form-text'
  | 'form-check'
  | 'form-radio'
  | 'form-select';

export const DRAWING_TOOLS: ReadonlySet<ToolId> = new Set([
  'text',
  'whiteout',
  'pen',
  'highlighter',
  'rect',
  'ellipse',
  'arrow',
  'line',
  'redact',
  'signature',
  'stamp',
  'image',
  'comment',
  'link',
  'form-text',
  'form-check',
  'form-radio',
  'form-select',
]);

export interface Point {
  x: number;
  y: number;
}

export interface AnnotationStyle {
  color?: string; // hex
  strokeWidth?: number;
  fontSize?: number;
  opacity?: number;
  /** Standard-font family for text, matching the original run when edited. */
  fontFamily?: 'helvetica' | 'times' | 'courier';
}

export interface BaseAnnotation {
  /** Stable unique id (crypto.randomUUID or counter fallback). */
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  style?: AnnotationStyle;
  createdAt: number;
}

export interface PenAnnotation extends BaseAnnotation {
  kind: 'pen' | 'highlighter';
  points: Point[];
}

export interface ShapeAnnotation extends BaseAnnotation {
  kind: 'rect' | 'ellipse' | 'line' | 'arrow';
  /** Exact endpoints in page space for directional shapes (line / arrow). */
  start?: Point;
  end?: Point;
}

export interface TextAnnotation extends BaseAnnotation {
  kind: 'text' | 'comment' | 'stamp';
  text: string;
  /** Stamps render with a border and bail color from style.color. */
}

export interface WhiteoutAnnotation extends BaseAnnotation {
  kind: 'whiteout' | 'redact';
}

export interface ImageAnnotation extends BaseAnnotation {
  kind: 'signature' | 'image';
  /** PNG data URL (transparent background for signatures). */
  dataUrl: string;
}

export interface LinkAnnotation extends BaseAnnotation {
  kind: 'link';
  url: string;
}

export interface FormAnnotation extends BaseAnnotation {
  kind: 'form-text' | 'form-check' | 'form-radio' | 'form-select';
  /** Unique AcroForm field name. */
  name: string;
  /** Text value, dropdown selection, or the selected radio export value. */
  value?: string;
  checked?: boolean;
  /** Choices for a dropdown; export values for a radio group. */
  options?: string[];
}

export type Annotation =
  | PenAnnotation
  | ShapeAnnotation
  | TextAnnotation
  | WhiteoutAnnotation
  | ImageAnnotation
  | LinkAnnotation
  | FormAnnotation;

/** Where an editor page's content comes from. */
export interface PageSource {
  kind: 'primary' | 'inserted' | 'blank';
  /** 0-based page index within its source document. */
  pageIndex: number;
  /** Which inserted document (index into the store's sources array). */
  docIndex?: number;
}

/** A page as the editor sees it: a source reference + live annotations. */
export interface EditorPage {
  /** Stable UI identity — survives reordering. */
  id: string;
  source: PageSource;
  /** Extra rotation applied on top of the source page: 0|90|180|270. */
  rotation: number;
  annotations: Annotation[];
}

export interface EditorDocument {
  /** Monotonic id — distinguishes two documents with identical page lists,
   *  which the per-page text cache must not conflate. */
  id: number;
  name: string;
  /** Source PDF bytes (kept for pdf.js rendering + export). */
  bytes: Uint8Array;
  pageCount: number;
  pages: EditorPage[];
  /** True when the source required a password to open. */
  wasEncrypted: boolean;
}

export const ROTATIONS: readonly number[] = [0, 90, 180, 270];

export function normalizeRotation(angle: number): number {
  return ((Math.round(angle / 90) * 90) % 360 + 360) % 360;
}

/** Minimal collision-free id generator (crypto when available). */
let idCounter = 0;
export function nextAnnotationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  idCounter += 1;
  return `ann-${Date.now().toString(36)}-${idCounter}`;
}

export function nextPageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  idCounter += 1;
  return `page-${Date.now().toString(36)}-${idCounter}`;
}
