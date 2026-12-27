import { getDocumentInfo } from '../../lib/pdf/pdfDocumentService';
import {
  addPageNumbers,
  addWatermark,
  extractPages,
  mergePdfs,
  splitByRanges,
  splitEveryN,
  splitOddEven,
  zipFiles,
} from '../../lib/pdf/pdfPageOpsService';
import { parsePageRanges } from '../../lib/pdf/rangeParser';
import { compress, encrypt, unlock } from '../../lib/pdf/pdfSecurityService';
import { convertWebpToPng, imagesToPdf, sniffImageFormat } from '../../lib/convert/imageImportService';
import { exportPagesAsImages } from '../../lib/convert/imageExportService';
import type { ImageFormat } from '../../lib/convert/imageExportService';
import { recognizePdf } from '../../lib/ocr/ocrService';
import { addSearchableTextLayer, countRecognizedWords } from '../../lib/ocr/searchableLayer';
import { PdfPasswordError, PdfParseError } from '../../lib/pdf/types';
import type { CompressionLevel, PageNumberOptions, WatermarkOptions } from '../../lib/pdf/types';
import type { ImageImportOptions, ImageInput } from '../../lib/convert/imageImportService';

/**
 * Toolbox actions: every quick-action tool expressed as a plain
 * bytes-in → bytes-out async function, with no DOM and no network. The
 * toolbox UI owns file picking, options state and downloading, so the whole
 * behaviour of Unlock / Protect / Compress / Merge / Split / Images→PDF /
 * Watermark / Page numbers is unit-testable without a browser.
 *
 * Every action returns a `ToolOutput[]` — one entry for a single download,
 * several when the tool produces a ZIP or a set of files. Downloads always
 * carry a derived name so the user can tell "report-unlocked.pdf" from
 * "report.pdf" in their downloads folder.
 */

export interface ToolInput {
  name: string;
  bytes: Uint8Array;
}

export interface ToolOutput {
  name: string;
  bytes: Uint8Array;
  /** Download MIME type; defaults to application/pdf. */
  mimeType?: string;
  /** One-line description shown next to the result in the toolbox. */
  detail?: string;
}

/** "report.pdf" → "report"; anything else is used as-is. */
export function baseName(name: string): string {
  const stem = name.replace(/\.[^.]+$/, '');
  return stem.length > 0 ? stem : 'document';
}

function pdfName(input: ToolInput, suffix: string): string {
  return `${baseName(input.name)}-${suffix}.pdf`;
}

/** Human-readable byte size, matching the landing dropzone's formatting. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'] as const;
  let value = bytes;
  let unitIndex = -1;
  do {
    value /= 1024;
    unitIndex += 1;
  } while (value >= 1024 && unitIndex < units.length - 1);
  return `${value.toFixed(1)} ${units[unitIndex] ?? 'GB'}`;
}

/** Message from any thrown value, without leaking "undefined". */
function messageOf(error: unknown, fallback: string): string {
  if (error instanceof RangeError || error instanceof PdfParseError || error instanceof PdfPasswordError) {
    return error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export { messageOf as toolErrorMessage };

/* ------------------------------------------------------------------ */
/* Unlock                                                              */
/* ------------------------------------------------------------------ */

export async function runUnlock(input: ToolInput, password: string): Promise<ToolOutput[]> {
  if (input.bytes.length === 0) throw new PdfParseError('The file is empty');
  try {
    const bytes = await unlock(input.bytes, password);
    return [
      {
        name: pdfName(input, 'unlocked'),
        bytes,
        detail: 'Password removed — this copy opens without one.',
      },
    ];
  } catch (error) {
    throw new Error(messageOf(error, 'Could not unlock this PDF.'));
  }
}

/* ------------------------------------------------------------------ */
/* Protect                                                             */
/* ------------------------------------------------------------------ */

export interface ProtectOptions {
  userPassword: string;
  ownerPassword?: string;
  printing?: boolean;
  copying?: boolean;
  modifying?: boolean;
}

export async function runProtect(input: ToolInput, options: ProtectOptions): Promise<ToolOutput[]> {
  if (input.bytes.length === 0) throw new PdfParseError('The file is empty');
  if (options.userPassword.length === 0 && (options.ownerPassword ?? '').length === 0) {
    throw new Error('Set an open password, an owner password, or both.');
  }
  try {
    const bytes = await encrypt(input.bytes, {
      userPassword: options.userPassword,
      ...(options.ownerPassword ? { ownerPassword: options.ownerPassword } : {}),
      permissions: {
        printing: options.printing !== false,
        copying: options.copying !== false,
        modifying: options.modifying !== false,
      },
    });
    return [
      {
        name: pdfName(input, 'protected'),
        bytes,
        detail: 'AES-256 encryption applied on this device.',
      },
    ];
  } catch (error) {
    throw new Error(messageOf(error, 'Could not encrypt this PDF.'));
  }
}

/* ------------------------------------------------------------------ */
/* Compress                                                            */
/* ------------------------------------------------------------------ */

export interface CompressOutcome extends ToolOutput {
  originalSize: number;
  compressedSize: number;
  savingsPercent: number;
}

export async function runCompress(input: ToolInput, level: CompressionLevel): Promise<ToolOutput[]> {
  if (input.bytes.length === 0) throw new PdfParseError('The file is empty');
  try {
    const result = await compress(input.bytes, level);
    const outcome: CompressOutcome = {
      name: pdfName(input, `compressed-${level}`),
      bytes: result.bytes,
      originalSize: result.originalSize,
      compressedSize: result.compressedSize,
      savingsPercent: result.savingsPercent,
      detail:
        result.savingsPercent > 0
          ? `${formatBytes(result.originalSize)} → ${formatBytes(result.compressedSize)} (${result.savingsPercent}% smaller)`
          : `Already optimal — ${formatBytes(result.originalSize)} in, ${formatBytes(result.compressedSize)} out.`,
    };
    return [outcome];
  } catch (error) {
    throw new Error(messageOf(error, 'Could not compress this PDF.'));
  }
}

/* ------------------------------------------------------------------ */
/* Merge                                                               */
/* ------------------------------------------------------------------ */

export interface MergeInput extends ToolInput {
  /** Required only for encrypted inputs. */
  password?: string;
}

export async function runMerge(inputs: MergeInput[]): Promise<ToolOutput[]> {
  if (inputs.length < 2) throw new Error('Add at least two PDFs to merge.');
  try {
    const result = await mergePdfs(
      inputs.map((input) => ({
        bytes: input.bytes,
        ...(input.password !== undefined ? { password: input.password } : {}),
      })),
    );
    return [
      {
        name: `${baseName(inputs[0]!.name)}-merged.pdf`,
        bytes: result.bytes,
        detail: `${inputs.length} files combined into ${result.pageCount} pages.`,
      },
    ];
  } catch (error) {
    throw new Error(messageOf(error, 'Could not merge these PDFs.'));
  }
}

/* ------------------------------------------------------------------ */
/* Split / extract                                                     */
/* ------------------------------------------------------------------ */

export type SplitMode =
  | { kind: 'ranges'; ranges: string }
  | { kind: 'every'; every: number }
  | { kind: 'odd-even' };

export async function runSplit(
  input: ToolInput,
  mode: SplitMode,
  password?: string,
): Promise<ToolOutput[]> {
  if (input.bytes.length === 0) throw new PdfParseError('The file is empty');
  const stem = baseName(input.name);
  let bytes = input.bytes;
  // Splitting reads with pdf-lib, which cannot open encrypted files — decrypt
  // first so a locked document behaves like any other.
  if (password) bytes = await unlock(bytes, password);

  try {
    if (mode.kind === 'ranges') {
      const info = await getDocumentInfo(bytes);
      const parsed = parsePageRanges(mode.ranges, info.pageCount);
      const result = await splitByRanges(bytes, parsed.groups, stem);
      return await packageFiles(result.files, stem);
    }
    if (mode.kind === 'every') {
      if (!Number.isInteger(mode.every) || mode.every < 1) {
        throw new Error('Pages per file must be a whole number of at least 1.');
      }
      const result = await splitEveryN(bytes, mode.every, stem);
      return await packageFiles(result.files, stem);
    }
    const result = await splitOddEven(bytes, stem);
    return await packageFiles(result.files, stem);
  } catch (error) {
    throw new Error(messageOf(error, 'Could not split this PDF.'));
  }
}

/** One PDF downloads directly; several are zipped so nothing is lost. */
async function packageFiles(
  files: Array<{ name: string; bytes: Uint8Array; pages: number[] }>,
  stem: string,
): Promise<ToolOutput[]> {
  if (files.length === 0) throw new PdfParseError('This PDF has no pages to split');
  const single = files[0]!;
  if (files.length === 1) {
    return [
      {
        name: single.name,
        bytes: single.bytes,
        detail: `Pages ${single.pages.join(', ')}.`,
      },
    ];
  }
  const zip = await zipFiles(files.map((file) => ({ name: file.name, bytes: file.bytes })));
  return [
    {
      name: `${stem}-split.zip`,
      bytes: zip,
      mimeType: 'application/zip',
      detail: `${files.length} files: ${files.map((file) => file.pages.join('+')).join(', ')}.`,
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Images → PDF                                                        */
/* ------------------------------------------------------------------ */

export async function runImagesToPdf(
  inputs: ImageInput[],
  options: ImageImportOptions = {},
): Promise<ToolOutput[]> {
  if (inputs.length === 0) throw new Error('Add at least one image.');
  try {
    const bytes = await imagesToPdf(inputs, options);
    return [
      {
        name: `${baseName(inputs[0]!.name)}-images.pdf`,
        bytes,
        detail: `${inputs.length} image${inputs.length === 1 ? '' : 's'} placed on ${
          options.pageSize === 'fit' ? 'image-sized' : (options.pageSize ?? 'a4').toUpperCase()
        } pages.`,
      },
    ];
  } catch (error) {
    throw new Error(messageOf(error, 'Could not build a PDF from these images.'));
  }
}

/* ------------------------------------------------------------------ */
/* PDF → Images                                                        */
/* ------------------------------------------------------------------ */

export interface PdfToImagesOptions {
  format?: ImageFormat;
  scale?: number;
  ranges?: string;
  password?: string;
}

export async function runPdfToImages(
  input: ToolInput,
  options: PdfToImagesOptions = {},
): Promise<ToolOutput[]> {
  if (input.bytes.length === 0) throw new PdfParseError('The file is empty');
  try {
    const info = await getDocumentInfo(
      input.bytes,
      ...(options.password ? [options.password] : []),
    );
    const trimmed = (options.ranges ?? '').trim();
    const pages =
      trimmed.length > 0 ? parsePageRanges(trimmed, info.pageCount).pages : undefined;
    const format = options.format ?? 'png';
    const scale = options.scale ?? 2;
    const result = await exportPagesAsImages(input.bytes, {
      format,
      scale,
      ...(pages ? { pages } : {}),
      ...(options.password ? { password: options.password } : {}),
    });
    return [
      {
        name: `${baseName(input.name)}-images.zip`,
        bytes: result.zip,
        mimeType: 'application/zip',
        detail: `${result.count} ${format.toUpperCase()} image${result.count === 1 ? '' : 's'} at ${scale * 72} DPI.`,
      },
    ];
  } catch (error) {
    throw new Error(messageOf(error, 'Could not export images from this PDF.'));
  }
}

/* ------------------------------------------------------------------ */
/* Watermark + page numbers                                            */
/* ------------------------------------------------------------------ */

export interface WatermarkInput extends WatermarkOptions {
  /** Optional image watermark; takes precedence over the text. */
  image?: { bytes: Uint8Array; scale?: number; opacity?: number };
}

export async function runWatermark(
  input: ToolInput,
  options: WatermarkInput,
): Promise<ToolOutput[]> {
  if (input.bytes.length === 0) throw new PdfParseError('The file is empty');
  if (!options.image && options.text.trim().length === 0) {
    throw new Error('Enter the watermark text, or choose an image.');
  }
  const label = options.image ? 'Image watermark' : `“${options.text.trim()}”`;
  const scope = options.allPages === false ? 'the first page only' : 'every page';
  try {
    let resolvedOptions: WatermarkInput = options;
    if (options.image && sniffImageFormat(options.image.bytes) === 'webp') {
      resolvedOptions = {
        ...options,
        image: {
          ...options.image,
          bytes: await convertWebpToPng(options.image.bytes),
        },
      };
    }
    const bytes = await addWatermark(input.bytes, resolvedOptions);
    return [
      {
        name: pdfName(input, 'watermarked'),
        bytes,
        detail: `${label} on ${scope}.`,
      },
    ];
  } catch (error) {
    throw new Error(messageOf(error, 'Could not watermark this PDF.'));
  }
}

export async function runPageNumbers(
  input: ToolInput,
  options: PageNumberOptions,
): Promise<ToolOutput[]> {
  if (input.bytes.length === 0) throw new PdfParseError('The file is empty');
  try {
    const bytes = await addPageNumbers(input.bytes, options);
    return [
      {
        name: pdfName(input, 'numbered'),
        bytes,
        detail: `Numbers added at the ${options.position.replace('-', ' ')}.`,
      },
    ];
  } catch (error) {
    throw new Error(messageOf(error, 'Could not add page numbers.'));
  }
}

/* ------------------------------------------------------------------ */
/* Extract                                                             */
/* ------------------------------------------------------------------ */

export async function runExtract(
  input: ToolInput,
  ranges: string,
  password?: string,
): Promise<ToolOutput[]> {
  if (input.bytes.length === 0) throw new PdfParseError('The file is empty');
  try {
    const bytes = password ? await unlock(input.bytes, password) : input.bytes;
    const info = await getDocumentInfo(bytes);
    const parsed = parsePageRanges(ranges, info.pageCount);
    const extracted = await extractPages(bytes, parsed.pages);
    return [
      {
        name: pdfName(input, `p${parsed.pages.slice(0, 6).join('-')}`),
        bytes: extracted,
        detail: `${parsed.pages.length} page${parsed.pages.length === 1 ? '' : 's'} extracted in the order you typed.`,
      },
    ];
  } catch (error) {
    throw new Error(messageOf(error, 'Could not extract those pages.'));
  }
}


/* ------------------------------------------------------------------ */
/* OCR                                                                 */
/* ------------------------------------------------------------------ */

export interface OcrToolOptions {
  /** Tesseract language code (default 'eng'). */
  language?: string;
  /** 1-based pages; empty/undefined = every page. */
  pages?: number[];
}

function ocrPageList(input: ToolInput, ranges: string): Promise<number[] | undefined> {
  const trimmed = ranges.trim();
  if (trimmed.length === 0) return Promise.resolve(undefined);
  return getDocumentInfo(input.bytes).then((info) => parsePageRanges(trimmed, info.pageCount).pages);
}

/**
 * Recognize text and write it back into the PDF as an invisible layer, so
 * the scan stays exactly as it was but becomes selectable and searchable.
 */
export async function runOcrSearchable(
  input: ToolInput,
  ranges: string,
  options: OcrToolOptions = {},
): Promise<ToolOutput[]> {
  if (input.bytes.length === 0) throw new PdfParseError('The file is empty');
  try {
    const pages = await ocrPageList(input, ranges);
    const result = await recognizePdf(input.bytes, {
      ...(options.language ? { language: options.language } : {}),
      ...(pages ? { pages } : {}),
    });
    const bytes = await addSearchableTextLayer(input.bytes, result.pages);
    const words = countRecognizedWords(result.pages);
    return [
      {
        name: `${baseName(input.name)}-searchable.pdf`,
        bytes,
        detail: `${words} word${words === 1 ? '' : 's'} added as an invisible text layer.`,
      },
    ];
  } catch (error) {
    throw new Error(messageOf(error, 'Could not build a searchable PDF.'));
  }
}
