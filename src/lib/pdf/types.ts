/**
 * Shared types for the PDF engine (all environment-agnostic: no DOM types,
 * so services run identically in the main thread, Web Workers, and tests).
 */

/** How a document reacted to `getDocument` — drives password UI flows. */
export type EncryptionStatus =
  | { encrypted: false }
  | { encrypted: true; passwordRequired: true }
  | { encrypted: true; passwordRequired: false };

export interface PdfMetadata {
  pageCount: number;
  /** 1-based page sizes in PDF points (72/inch). */
  pageSizes: Array<{ width: number; height: number; rotation: number }>;
  title?: string;
  author?: string;
  /** PDF version identifier, e.g. "1.7". */
  version?: string;
}

export class PdfPasswordError extends Error {
  readonly code = 'PDF_PASSWORD_ERROR';
  constructor(message = 'Incorrect password') {
    super(message);
    this.name = 'PdfPasswordError';
  }
}

export class PdfParseError extends Error {
  readonly code = 'PDF_PARSE_ERROR';
  constructor(message = 'Not a valid PDF file') {
    super(message);
    this.name = 'PdfParseError';
  }
}

export type RangeErrorCode =
  | 'empty'
  | 'syntax'
  | 'zero'
  | 'negative'
  | 'out-of-range'
  | 'reversed';

export class RangeParseError extends Error {
  readonly code: RangeErrorCode;
  readonly token: string;

  constructor(code: RangeErrorCode, token: string) {
    super(rangeErrorMessage(code, token));
    this.name = 'RangeParseError';
    this.code = code;
    this.token = token;
  }
}

export function rangeErrorMessage(code: RangeErrorCode, token: string): string {
  switch (code) {
    case 'empty':
      return 'Enter at least one page or range, e.g. "1-3, 5, 8-12".';
    case 'syntax':
      return `"${token}" is not a valid page or range — use numbers like "3" or "1-3".`;
    case 'zero':
      return `"${token}" — pages start at 1, there is no page 0.`;
    case 'negative':
      return `"${token}" — page numbers cannot be negative.`;
    case 'out-of-range':
      return `"${token}" is outside this document's page count.`;
    case 'reversed':
      return `"${token}" is a reversed range — put the smaller page first.`;
  }
}

export interface SplitResult {
  /** One PDF (as bytes) per requested group, in the user's order. */
  files: Array<{ name: string; bytes: Uint8Array; pages: number[] }>;
}

export interface MergeResult {
  bytes: Uint8Array;
  pageCount: number;
}

/** An image watermark: drawn centred, rotated like the text one. */
export interface WatermarkImageOptions {
  /** PNG or JPEG bytes. */
  bytes: Uint8Array;
  /** Fraction of the page width the image spans. Default 0.4. */
  scale?: number;
  /** 0–1. Defaults to the text watermark's 0.25. */
  opacity?: number;
}

export interface WatermarkOptions {
  text: string;
  /** Degrees counter-clockwise; defaults to a diagonal 45. */
  angle?: number;
  opacity?: number;
  fontSize?: number;
  /** Hex color, defaults to a muted gray that works on most pages. */
  color?: string;
  /** Apply to all pages (default true) when false only the first page. */
  allPages?: boolean;
  /** When set, an image watermark is drawn instead of the text. */
  image?: WatermarkImageOptions;
}

export interface PageNumberOptions {
  /** Position on the page. */
  position: 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right';
  /** "Page {n} of {total}" template; "{n}" and "{total}" are substituted. */
  template?: string;
  fontSize?: number;
  startAt?: number;
}

export interface EncryptOptions {
  userPassword: string;
  /** Defaults to the user password when omitted. */
  ownerPassword?: string;
  permissions?: {
    printing?: boolean;
    copying?: boolean;
    modifying?: boolean;
  };
}

export interface CompressionPresetMap {
  low: 'low';
  medium: 'medium';
  high: 'high';
}

export type CompressionLevel = keyof CompressionPresetMap;

export interface CompressionResult {
  bytes: Uint8Array;
  originalSize: number;
  compressedSize: number;
  /** 0–100, rounded; 0 when no savings. */
  savingsPercent: number;
}
