import { PDFDocument } from 'pdf-lib';

/**
 * Images → PDF: wrap PNG/JPEG/WebP images into a PDF with A4 / Letter /
 * fit-to-image page sizes, orientation detection, and margins.
 *
 * WebP is not natively embeddable by pdf-lib; in the browser it converts
 * through a canvas to PNG first (`convertWebpToPng`). Node/tests get a
 * typed error for WebP instead of a silent wrong-format embed.
 */

export type PageSizePreset = 'a4' | 'letter' | 'fit';

export interface ImageImportOptions {
  /** Page size preset; 'fit' sizes pages to each image (+ margins). */
  pageSize?: PageSizePreset;
  /** Margin in points applied on every side (default 24). */
  margin?: number;
  /** Only meaningful for a4/letter; 'auto' picks by image aspect ratio. */
  orientation?: 'auto' | 'portrait' | 'landscape';
}

export interface ImageInput {
  bytes: Uint8Array;
  name: string;
}

export type ImageFormatKind = 'png' | 'jpeg' | 'webp' | 'unknown';

export function sniffImageFormat(bytes: Uint8Array): ImageFormatKind {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && // RIFF
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50 // WEBP
  ) {
    return 'webp';
  }
  return 'unknown';
}

/** JPEG dimensions from the SOF0/SOF2 marker (baseline & progressive). */
export function jpegDimensions(bytes: Uint8Array): { width: number; height: number } {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1]!;
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      const height = (bytes[offset + 5]! << 8) | bytes[offset + 6]!;
      const width = (bytes[offset + 7]! << 8) | bytes[offset + 8]!;
      return { width, height };
    }
    const length = (bytes[offset + 2]! << 8) | bytes[offset + 3]!;
    offset += 2 + length;
  }
  return { width: 0, height: 0 };
}

/**
 * Browser-only: re-encode WebP bytes to PNG via a canvas. Throws outside
 * browsers (node/vitest) — callers map that to a user-facing message.
 */
export async function convertWebpToPng(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    throw new Error('WebP import requires a browser environment.');
  }
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'image/webp',
  });
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');
  ctx.drawImage(bitmap, 0, 0);
  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const binary = atob(base64);
  const png = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) png[i] = binary.charCodeAt(i);
  return png;
}

const PAGE_SIZES: Record<Exclude<PageSizePreset, 'fit'>, { width: number; height: number }> = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
};

export interface NormalizedImage {
  bytes: Uint8Array;
  format: Exclude<ImageFormatKind, 'unknown'>;
  width: number;
  height: number;
  name: string;
}

export async function normalizeImages(inputs: ImageInput[]): Promise<NormalizedImage[]> {
  const normalized: NormalizedImage[] = [];
  for (const input of inputs) {
    const format = sniffImageFormat(input.bytes);
    if (format === 'unknown') {
      throw new Error(`"${input.name}" is not a PNG, JPEG, or WebP image.`);
    }
    let bytes = input.bytes;
    let effective = format;
    if (format === 'webp') {
      bytes = await convertWebpToPng(bytes);
      effective = 'png';
    }
    const readU32 = (offset: number): number =>
      ((bytes[offset]! << 24) | (bytes[offset + 1]! << 16) | (bytes[offset + 2]! << 8) | bytes[offset + 3]!) >>> 0;
    const dims =
      effective === 'png'
        ? { width: readU32(16), height: readU32(20) }
        : jpegDimensions(bytes);
    if (dims.width <= 0 || dims.height <= 0) {
      throw new Error(`"${input.name}" could not be measured — the file may be corrupt.`);
    }
    normalized.push({ bytes, format: effective, width: dims.width, height: dims.height, name: input.name });
  }
  return normalized;
}

export async function imagesToPdf(
  inputs: ImageInput[],
  options: ImageImportOptions = {},
): Promise<Uint8Array> {
  if (inputs.length === 0) {
    throw new Error('Add at least one image.');
  }
  const images = await normalizeImages(inputs);
  const margin = Math.max(0, options.margin ?? 24);
  const preset = options.pageSize ?? 'a4';

  const doc = await PDFDocument.create();
  for (const image of images) {
    const embedded =
      image.format === 'png' ? await doc.embedPng(image.bytes) : await doc.embedJpg(image.bytes);

    if (preset === 'fit') {
      const width = image.width + margin * 2;
      const height = image.height + margin * 2;
      const page = doc.addPage([width, height]);
      page.drawImage(embedded, { x: margin, y: margin, width: image.width, height: image.height });
      continue;
    }

    const base = PAGE_SIZES[preset];
    // 'auto' is the default: landscape for wide images, portrait otherwise.
    const orientation =
      (options.orientation ?? 'auto') === 'auto'
        ? image.width >= image.height
          ? 'landscape'
          : 'portrait'
        : options.orientation!;
    const pageSize =
      orientation === 'landscape'
        ? { width: Math.max(base.width, base.height), height: Math.min(base.width, base.height) }
        : { width: Math.min(base.width, base.height), height: Math.max(base.width, base.height) };

    const page = doc.addPage([pageSize.width, pageSize.height]);
    const maxMargin = Math.max(0, (Math.min(pageSize.width, pageSize.height) - 36) / 2);
    const effectiveMargin = Math.min(margin, maxMargin);
    const innerWidth = Math.max(1, pageSize.width - effectiveMargin * 2);
    const innerHeight = Math.max(1, pageSize.height - effectiveMargin * 2);
    const scale = Math.min(innerWidth / image.width, innerHeight / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    page.drawImage(embedded, {
      x: (pageSize.width - drawWidth) / 2,
      y: (pageSize.height - drawHeight) / 2,
      width: drawWidth,
      height: drawHeight,
    });
  }
  return doc.save();
}
