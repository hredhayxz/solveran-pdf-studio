import { PDFDocument, StandardFonts, degrees, rgb, PDFName, PDFString } from 'pdf-lib';
import { getDocumentInfo, loadPdfjs, pdfDocumentOptions } from '../../lib/pdf/pdfDocumentService';
import { sanitizeWinAnsi } from '../../lib/pdf/pdfPageOpsService';
import { isEncrypted, unlock } from '../../lib/pdf/pdfSecurityService';
import { convertWebpToPng, sniffImageFormat } from '../../lib/convert/imageImportService';
import { getSourceBytesFor, getEditorState, getSourcePassword } from './store';
import { deriveUnrotatedDims, pageToScreen, rectToCanvasBox } from './coordinates';
import { nextAnnotationId } from './types';
import { groupRadioFields } from './pdfFormFields';
import type { PdfFormField } from './pdfFormFields';
import type { Annotation, EditorPage } from './types';

/**
 * Export pipeline: editor state → PDF bytes.
 *
 * - Regular pages are copied from their source and annotations are drawn as
 *   vectors (pdf-lib), honoring page rotation.
 * - Pages containing **redaction** annotations are RASTERIZED: the page is
 *   rendered via pdf.js with the redaction boxes painted black, and the
 *   page content is replaced wholesale by that image. Underlying text is
 *   genuinely gone from the exported file — never just a black box drawn
 *   on top.
 * - Blank pages are emitted with their neighbors' size (or A4).
 * - Form fields become real AcroForm fields; links become real Link annots.
 */

export interface ExportResult {
  bytes: Uint8Array;
  pageCount: number;
  /** Pages that were rasterized for true redaction. */
  rasterizedPages: number;
}

function hexToRgb(hex: string | undefined, fallback = { r: 0, g: 0, b: 0 }): { r: number; g: number; b: number } {
  if (!hex) return fallback;
  const raw = hex.replace('#', '');
  const expanded = raw.length === 3 ? Array.from(raw, (c) => c + c).join('') : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) return fallback;
  const value = Number.parseInt(expanded, 16);
  return { r: ((value >> 16) & 255) / 255, g: ((value >> 8) & 255) / 255, b: (value & 255) / 255 };
}

/** Render a source page (pdf.js) and return a PNG data URL with black boxes painted. */
async function rasterizePageWithRedactions(
  source: { bytes: Uint8Array; pageIndex: number },
  rotation: number,
  annotations: Annotation[],
  pageDims: { width: number; height: number },
): Promise<string> {
  const pdfjs = await loadPdfjs();
  const scale = 2;
  const swap = rotation === 90 || rotation === 270;
  const canvasWidth = Math.ceil((swap ? pageDims.height : pageDims.width) * scale);
  const canvasHeight = Math.ceil((swap ? pageDims.width : pageDims.height) * scale);

  const task = pdfjs.getDocument(pdfDocumentOptions(source.bytes, getSourcePassword() ?? undefined));
  const doc = await task.promise;
  try {
    const pdfPage = await doc.getPage(source.pageIndex + 1);
    // `rotation` is the TOTAL rotation (intrinsic /Rotate + user extra) and
    // replaces pdf.js's default — never add the intrinsic again.
    const viewport = pdfPage.getViewport({ scale, rotation: rotation as 0 | 90 | 180 | 270 });
    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable for redaction rasterization');
    await pdfPage.render({ canvas, canvasContext: ctx, viewport } as Parameters<typeof pdfPage.render>[0]).promise;

    // Paint sibling annotations FIRST (so the ink the user added survives
    // rasterization), then the black redaction boxes LAST — a black box can
    // never be drawn over by other content (security-first ordering).
    await paintAnnotationsOnCanvas(ctx, annotations, pageDims, rotation, scale);
    ctx.fillStyle = '#000000';
    for (const annotation of annotations) {
      if (annotation.kind !== 'redact') continue;
      const canvasBox = rectToCanvasBox(annotation, pageDims, rotation, scale);
      ctx.fillRect(canvasBox.x, canvasBox.y, canvasBox.width, canvasBox.height);
    }
    return canvas.toDataURL('image/png');
  } finally {
    // pdf.js v6: destroy lives on the loading task, not the proxy.
    await task.destroy().catch(() => undefined);
  }
}

async function embedDataUrlImage(pdf: PDFDocument, dataUrl: string) {
  const comma = dataUrl.indexOf(',');
  const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

  const format = sniffImageFormat(bytes);
  if (format === 'jpeg') return pdf.embedJpg(bytes);
  if (format === 'webp') return pdf.embedPng(await convertWebpToPng(bytes));
  if (format === 'png') return pdf.embedPng(bytes);

  if (typeof document !== 'undefined' && typeof Image === 'function') {
    const pngDataUrl = await new Promise<string>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, img.naturalWidth);
        canvas.height = Math.max(1, img.naturalHeight);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 2D context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Could not decode image'));
      img.src = dataUrl;
    });
    const pngBase64 = pngDataUrl.slice(pngDataUrl.indexOf(',') + 1);
    const pngBin = atob(pngBase64);
    const pngBytes = new Uint8Array(pngBin.length);
    for (let i = 0; i < pngBin.length; i++) pngBytes[i] = pngBin.charCodeAt(i);
    return pdf.embedPng(pngBytes);
  }

  return pdf.embedPng(bytes);
}

/** The three standard families an edited text run can match. */
interface StandardFontSet {
  helvetica: import('pdf-lib').PDFFont;
  times: import('pdf-lib').PDFFont;
  courier: import('pdf-lib').PDFFont;
}

function drawAnnotation(
  page: import('pdf-lib').PDFPage,
  annotation: Annotation,
  fonts: StandardFontSet,
  pageDims: { width: number; height: number },
  context: import('pdf-lib').PDFContext,
): void {
  const style = annotation.style ?? {};
  // Edited text keeps the family of the run it replaced; everything else
  // (stamps, links, comments) stays on Helvetica.
  const font = fonts[style.fontFamily ?? 'helvetica'] ?? fonts.helvetica;
  const opacity = style.opacity ?? 1;
  const strokeWidth = style.strokeWidth ?? 2;

  switch (annotation.kind) {
    case 'pen':
    case 'highlighter': {
      const c = hexToRgb(style.color, { r: 0.04, g: 0.34, b: 0.82 });
      const width = annotation.kind === 'highlighter' ? (style.strokeWidth ?? 8) * 3 : (style.strokeWidth ?? 2);
      const alpha = annotation.kind === 'highlighter' ? (style.opacity ?? 0.35) : opacity;
      const pts = annotation.points;
      for (let i = 1; i < pts.length; i++) {
        page.drawLine({
          start: { x: pts[i - 1]!.x, y: pts[i - 1]!.y },
          end: { x: pts[i]!.x, y: pts[i]!.y },
          thickness: width,
          color: rgb(c.r, c.g, c.b),
          opacity: alpha,
        });
      }
      break;
    }
    case 'rect': {
      const c = hexToRgb(style.color);
      page.drawRectangle({
        x: annotation.x,
        y: annotation.y,
        width: annotation.width,
        height: annotation.height,
        borderColor: rgb(c.r, c.g, c.b),
        borderWidth: strokeWidth,
        opacity: 0,
        borderOpacity: opacity,
      });
      break;
    }
    case 'ellipse': {
      const c = hexToRgb(style.color);
      page.drawEllipse({
        x: annotation.x + annotation.width / 2,
        y: annotation.y + annotation.height / 2,
        xScale: Math.max(annotation.width / 2, 1),
        yScale: Math.max(annotation.height / 2, 1),
        borderColor: rgb(c.r, c.g, c.b),
        borderWidth: strokeWidth,
        borderOpacity: opacity,
      });
      break;
    }
    case 'line':
    case 'arrow': {
      const c = hexToRgb(style.color);
      const startPt = annotation.start ?? { x: annotation.x, y: annotation.y + annotation.height };
      const endPt = annotation.end ?? { x: annotation.x + annotation.width, y: annotation.y };
      page.drawLine({
        start: startPt,
        end: endPt,
        thickness: strokeWidth,
        color: rgb(c.r, c.g, c.b),
        opacity,
      });
      const dx = endPt.x - startPt.x;
      const dy = endPt.y - startPt.y;
      if (annotation.kind === 'arrow' && Math.hypot(dx, dy) > 0) {
        // Arrowhead at the end point, oriented along the exact drag direction.
        const angle = Math.atan2(dy, dx);
        const head = 10;
        for (const spread of [Math.PI * 0.85, -Math.PI * 0.85]) {
          page.drawLine({
            start: endPt,
            end: {
              x: endPt.x + Math.cos(angle + spread) * head,
              y: endPt.y + Math.sin(angle + spread) * head,
            },
            thickness: strokeWidth,
            color: rgb(c.r, c.g, c.b),
            opacity,
          });
        }
      }
      break;
    }
    case 'whiteout': {
      page.drawRectangle({
        x: annotation.x,
        y: annotation.y,
        width: annotation.width,
        height: annotation.height,
        color: rgb(1, 1, 1),
        opacity: 1,
      });
      break;
    }
    case 'redact': {
      // Rasterized pages skip regular redact drawing entirely; this branch
      // only runs for safety if a redact survives on a non-rasterized page.
      page.drawRectangle({
        x: annotation.x,
        y: annotation.y,
        width: annotation.width,
        height: annotation.height,
        color: rgb(0, 0, 0),
        opacity: 1,
      });
      break;
    }
    case 'text':
    case 'comment': {
      const c = hexToRgb(style.color, { r: 0.12, g: 0.12, b: 0.12 });
      const size = style.fontSize ?? (annotation.kind === 'comment' ? 10 : 14);
      const lines = sanitizeWinAnsi(annotation.text).split('\n');
      let y = annotation.y + annotation.height - size;
      for (const line of lines) {
        page.drawText(line, {
          x: annotation.x,
          y: Math.max(y, annotation.y),
          size,
          font,
          color: rgb(c.r, c.g, c.b),
          opacity,
        });
        y -= size * 1.3;
      }
      break;
    }
    case 'stamp': {
      const c = hexToRgb(style.color, { r: 0.7, g: 0.15, b: 0.15 });
      const size = style.fontSize ?? 22;
      const label = sanitizeWinAnsi(annotation.text);
      page.drawRectangle({
        x: annotation.x,
        y: annotation.y,
        width: annotation.width,
        height: annotation.height,
        borderColor: rgb(c.r, c.g, c.b),
        borderWidth: 2,
        opacity: 0,
        borderOpacity: opacity,
      });
      page.drawText(label, {
        x: annotation.x + 8,
        y: annotation.y + annotation.height / 2 - size / 2.6,
        size,
        font,
        color: rgb(c.r, c.g, c.b),
        opacity,
      });
      break;
    }
    case 'signature':
    case 'image':
      // Images are embedded + drawn by the async export loop below.
      break;
    case 'link': {
      const c = hexToRgb(style.color, { r: 0.04, g: 0.34, b: 0.82 });
      const label = annotation.url;
      const size = style.fontSize ?? 12;
      page.drawText(label, {
        x: annotation.x,
        y: annotation.y,
        size,
        font,
        color: rgb(c.r, c.g, c.b),
        opacity,
      });
      // Real Link annotation via the low-level dict.
      const rect = [
        annotation.x - 1,
        annotation.y - 2,
        annotation.x + annotation.width + 1,
        annotation.y + annotation.height + 4,
      ];
      const border = context.obj([]);
      const action = context.obj({
        Type: 'Action',
        S: 'URI',
        URI: PDFString.of(annotation.url),
      });
      const annot = context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: context.obj(rect),
        Border: border,
        A: action,
      });
      const ref = context.register(annot);
      const existing = page.node.get(PDFName.of('Annots'));
      if (existing) {
        const annots = existing as import('pdf-lib').PDFArray;
        annots.push(ref);
      } else {
        page.node.set(PDFName.of('Annots'), context.obj([ref]));
      }
      void pageDims;
      break;
    }
    case 'form-text':
    case 'form-check':
      // Handled by the AcroForm pass in exportPdf (needs the form object).
      break;
  }
}

export async function exportPdf(): Promise<ExportResult> {
  const state = getEditorState();
  const document = state.document;
  if (!document) throw new Error('No document is open.');

  const out = await PDFDocument.create();
  const font = await out.embedFont(StandardFonts.Helvetica);
  const fonts: StandardFontSet = {
    helvetica: font,
    times: await out.embedFont(StandardFonts.TimesRoman),
    courier: await out.embedFont(StandardFonts.Courier),
  };
  const form = out.getForm();
  const usedFieldNames = new Set<string>();
  let rasterizedPages = 0;

  // Fields the source PDF already had. They are re-created on the matching
  // output page because pdf-lib's copyPages carries the widget annotations
  // but registers no AcroForm in the output, so a copied field can never be
  // re-filled or flattened.
  const existingFields = state.formFields;
  const fieldValues = state.formValues;
  const radioGroups = groupRadioFields(existingFields);
  /** Source page numbers that already received their fields. */
  const fieldPagesDone = new Set<number>();
  const radioGroupsDone = new Set<string>();

  // Cache embedded source docs for copyPages.
  const sourceCache = new Map<string, { doc: PDFDocument; info: { pageSizes: Array<{ width: number; height: number; rotation: number }> } }>();
  const loadSource = async (source: EditorPage['source']) => {
    const resolved = getSourceBytesFor(source);
    if (!resolved) return null;
    const key = `${source.kind}:${source.docIndex ?? 'primary'}`;
    if (!sourceCache.has(key)) {
      let bytes = resolved.bytes;
      // Encrypted sources (opened earlier via the password dialog) must be
      // decrypted before pdf-lib can copy their pages — the password used
      // to open the document is kept in the store for exactly this.
      if (await isEncrypted(bytes)) {
        bytes = await unlock(bytes, getSourcePassword() ?? '');
      }
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
      const info = await getDocumentInfo(bytes).catch(() => null);
      sourceCache.set(key, { doc, info: { pageSizes: info?.pageSizes ?? [] } });
    }
    return sourceCache.get(key)!;
  };

  let previousDims: { width: number; height: number } | null = null;
  const fallbackDims: { width: number; height: number } = { width: 595.28, height: 841.89 };

  for (const editorPage of document.pages) {
    const hasRedactions = editorPage.annotations.some((a) => a.kind === 'redact');
    const source = getSourceBytesFor(editorPage.source);

    if (editorPage.source.kind === 'blank') {
      const dims: { width: number; height: number } = previousDims ?? fallbackDims;
      const page = out.addPage([dims.width, dims.height]);
      const images = await embedPageImages(out, editorPage);
      drawPageAnnotations(page, editorPage, { fonts, form, usedFieldNames, context: out.context, dims, images });
      previousDims = dims;
      continue;
    }

    if (!source) {
      // Unresolvable source (shouldn't happen): emit a blank page to stay valid.
      const dims: { width: number; height: number } = previousDims ?? fallbackDims;
      out.addPage([dims.width, dims.height]);
      previousDims = dims;
      continue;
    }

    const cached = await loadSource(editorPage.source);
    const infoSize = cached?.info.pageSizes[source.pageIndex];
    // pdf.js reports ROTATED dims; annotation coordinates live in the
    // UN-ROTATED page space pdf-lib draws in.
    const dims = deriveUnrotatedDims(
      {
        width: infoSize?.width ?? previousDims?.width ?? fallbackDims.width,
        height: infoSize?.height ?? previousDims?.height ?? fallbackDims.height,
      },
      infoSize?.rotation ?? 0,
    );

    if (hasRedactions) {
      // TRUE redaction: replace the whole page with a rasterized image.
      const dataUrl = await rasterizePageWithRedactions(
        source,
        editorPage.rotation,
        editorPage.annotations,
        dims,
      );
      const png = await embedDataUrlImage(out, dataUrl);
      const swap = editorPage.rotation === 90 || editorPage.rotation === 270;
      const page = out.addPage([swap ? dims.height : dims.width, swap ? dims.width : dims.height]);
      page.drawImage(png, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
      rasterizedPages += 1;
      previousDims = { width: page.getWidth(), height: page.getHeight() };
      continue;
    }

    const [copied] = await out.copyPages(cached!.doc, [source.pageIndex]);
    const page = out.addPage(copied);
    if (editorPage.rotation !== 0) {
      page.setRotation(degrees(editorPage.rotation));
    }
    const images = await embedPageImages(out, editorPage);
    drawPageAnnotations(page, editorPage, { fonts, form, usedFieldNames, context: out.context, dims, images });

    const sourcePageNumber = source.pageIndex + 1;
    if (existingFields.length > 0 && !fieldPagesDone.has(sourcePageNumber)) {
      fieldPagesDone.add(sourcePageNumber);
      applyExistingFormFields(page, sourcePageNumber, {
        form,
        usedFieldNames,
        fields: existingFields,
        values: fieldValues,
        radioGroups,
        radioGroupsDone,
      });
    }
    previousDims = { width: page.getWidth(), height: page.getHeight() };
  }

  // Register appearance streams for every field (editor-created and
  // re-created alike), then flatten on request.
  try {
    form.updateFieldAppearances(font);
  } catch {
    /* An unsupported field font must not fail the export. */
  }
  if (state.flattenForm) {
    try {
      form.flatten();
    } catch {
      /* Flattening is best-effort; the values are already set either way. */
    }
  }

  const bytes = await out.save();
  return { bytes, pageCount: document.pages.length, rasterizedPages };
}

interface ExistingFieldContext {
  form: import('pdf-lib').PDFForm;
  usedFieldNames: Set<string>;
  fields: PdfFormField[];
  values: Record<string, string | boolean>;
  radioGroups: Map<string, PdfFormField[]>;
  radioGroupsDone: Set<string>;
}

/**
 * Re-create the source document's form fields on one output page, carrying
 * the values the user typed in the form panel.
 */
function applyExistingFormFields(
  page: import('pdf-lib').PDFPage,
  pageNumber: number,
  ctx: ExistingFieldContext,
): void {
  const { form, usedFieldNames, values } = ctx;

  for (const field of ctx.fields) {
    if (field.pageNumber !== pageNumber) continue;
    if (field.type === 'signature' || field.readOnly) continue;
    const name = field.name;
    if (!name || usedFieldNames.has(name)) continue;

    const box = {
      x: field.x,
      y: field.y,
      width: Math.max(field.width, 8),
      height: Math.max(field.height, 8),
    };

    try {
      switch (field.type) {
        case 'text': {
          const text = sanitizeWinAnsi(String(values[name] ?? field.value ?? ''));
          const created = form.createTextField(name);
          created.addToPage(page, box);
          if (text) created.setText(text);
          usedFieldNames.add(name);
          break;
        }
        case 'checkbox': {
          const created = form.createCheckBox(name);
          created.addToPage(page, box);
          if (values[name] === true) created.check();
          else created.uncheck();
          usedFieldNames.add(name);
          break;
        }
        case 'radio': {
          if (ctx.radioGroupsDone.has(name)) break;
          const group = ctx.radioGroups.get(name) ?? [field];
          const selected = String(values[name] ?? '');
          const created = form.createRadioGroup(name);
          for (const option of group) {
            const exportValue = option.exportValue ?? option.value ?? option.name;
            if (!exportValue) continue;
            created.addOptionToPage(exportValue, page, {
              x: option.x,
              y: option.y,
              width: Math.max(option.width, 8),
              height: Math.max(option.height, 8),
            });
            if (selected && selected === exportValue) created.select(exportValue);
          }
          ctx.radioGroupsDone.add(name);
          usedFieldNames.add(name);
          break;
        }
        case 'dropdown': {
          const choices = (field.options ?? []).map((option) => sanitizeWinAnsi(option));
          const created = form.createDropdown(name);
          if (choices.length > 0) created.addOptions(choices);
          created.addToPage(page, box);
          const selected = String(values[name] ?? '');
          if (selected) {
            try {
              created.select(sanitizeWinAnsi(selected));
            } catch {
              /* Value not in the option list: keep it as a free-text field. */
            }
          }
          usedFieldNames.add(name);
          break;
        }
        case 'listbox': {
          const choices = (field.options ?? []).map((option) => sanitizeWinAnsi(option));
          const created = form.createOptionList(name);
          if (choices.length > 0) created.addOptions(choices);
          created.addToPage(page, box);
          const selected = String(values[name] ?? '');
          if (selected) {
            try {
              created.select(sanitizeWinAnsi(selected));
            } catch {
              /* Same as above. */
            }
          }
          usedFieldNames.add(name);
          break;
        }
      }
    } catch {
      // A malformed field must not abort the whole export.
    }
  }
}

interface DrawContext {
  fonts: StandardFontSet;
  form: import('pdf-lib').PDFForm;
  usedFieldNames: Set<string>;
  context: import('pdf-lib').PDFContext;
  dims: { width: number; height: number };
  /** Pre-embedded images keyed by annotation id. */
  images: Map<string, import('pdf-lib').PDFImage>;
}

function drawPageAnnotations(
  page: import('pdf-lib').PDFPage,
  editorPage: EditorPage,
  ctx: DrawContext,
): void {
  for (const annotation of editorPage.annotations) {
    if (annotation.kind === 'redact') continue; // handled by rasterization
    if (annotation.kind === 'signature' || annotation.kind === 'image') {
      const image = ctx.images.get(annotation.id);
      if (image) {
        page.drawImage(image, {
          x: annotation.x,
          y: annotation.y,
          width: Math.max(annotation.width, 8),
          height: Math.max(annotation.height, 8),
          opacity: annotation.style?.opacity ?? 1,
        });
      }
      continue;
    }
    if (
      annotation.kind === 'form-text' ||
      annotation.kind === 'form-check' ||
      annotation.kind === 'form-radio' ||
      annotation.kind === 'form-select'
    ) {
      drawFormField(page, annotation, ctx);
      continue;
    }
    drawAnnotation(page, annotation, ctx.fonts, ctx.dims, ctx.context);
  }
}

/** Pre-embed every signature/image annotation of a page for synchronous drawing. */
async function embedPageImages(
  pdf: PDFDocument,
  editorPage: EditorPage,
): Promise<Map<string, import('pdf-lib').PDFImage>> {
  const images = new Map<string, import('pdf-lib').PDFImage>();
  for (const annotation of editorPage.annotations) {
    if (annotation.kind === 'signature' || annotation.kind === 'image') {
      try {
        images.set(annotation.id, await embedDataUrlImage(pdf, annotation.dataUrl));
      } catch {
        // Unreadable image data: skip rather than fail the whole export.
      }
    }
  }
  return images;
}

function drawFormField(
  page: import('pdf-lib').PDFPage,
  annotation: import('./types').FormAnnotation,
  ctx: DrawContext,
): void {
  let name = annotation.name || `field-${annotation.id.slice(0, 6)}`;
  while (ctx.usedFieldNames.has(name)) name = `${name}_2`;
  ctx.usedFieldNames.add(name);

  if (annotation.kind === 'form-text') {
    const field = ctx.form.createTextField(name);
    field.addToPage(page, {
      x: annotation.x,
      y: annotation.y,
      width: Math.max(annotation.width, 40),
      height: Math.max(annotation.height, 16),
    });
    if (annotation.value) field.setText(sanitizeWinAnsi(annotation.value));
    return;
  }
  if (annotation.kind === 'form-check') {
    const field = ctx.form.createCheckBox(name);
    field.addToPage(page, {
      x: annotation.x,
      y: annotation.y,
      width: Math.max(annotation.width, 16),
      height: Math.max(annotation.height, 16),
    });
    if (annotation.checked) field.check();
    return;
  }
  if (annotation.kind === 'form-radio') {
    const options = (annotation.options ?? []).map((option) => sanitizeWinAnsi(option));
    if (options.length === 0) return;
    const group = ctx.form.createRadioGroup(name);
    const rowHeight = Math.max(annotation.height, 8) / options.length;
    options.forEach((option, index) => {
      group.addOptionToPage(option, page, {
        x: annotation.x + 1,
        y: annotation.y + Math.max(annotation.height, 8) - rowHeight * (index + 1),
        width: Math.max(Math.min(rowHeight, 14), 8),
        height: Math.max(Math.min(rowHeight, 14), 8),
      });
      if (annotation.value === option) group.select(option);
    });
    return;
  }
  if (annotation.kind === 'form-select') {
    const options = (annotation.options ?? []).map((option) => sanitizeWinAnsi(option));
    const dropdown = ctx.form.createDropdown(name);
    if (options.length > 0) dropdown.addOptions(options);
    dropdown.addToPage(page, {
      x: annotation.x,
      y: annotation.y,
      width: Math.max(annotation.width, 40),
      height: Math.max(annotation.height, 16),
    });
    if (annotation.value) {
      try {
        dropdown.select(sanitizeWinAnsi(annotation.value));
      } catch {
        /* Value not in the list: leave the dropdown unselected. */
      }
    }
  }
}

/** Test-only helper: build a deterministic annotation with defaults. */
export function makeAnnotationForTests(patch: Partial<Annotation> & { kind: Annotation['kind'] }): Annotation {
  return {
    id: nextAnnotationId(),
    x: 10,
    y: 10,
    width: 100,
    height: 30,
    createdAt: 0,
    ...patch,
  } as Annotation;
}

/**
 * Paint editor annotations onto a 2D canvas in SCREEN space (canvas px,
 * top-left origin) — used by the redaction rasterizer so sibling ink
 * survives page rasterization. Signature/image dataUrls load on demand.
 */
async function paintAnnotationsOnCanvas(
  ctx: CanvasRenderingContext2D,
  annotations: Annotation[],
  dims: { width: number; height: number },
  rotation: number,
  scale: number,
): Promise<void> {
  const imageCache = new Map<string, HTMLImageElement>();
  for (const annotation of annotations) {
    if (annotation.kind === 'redact') continue; // painted separately, last
    const style = annotation.style ?? {};
    const opacity = style.opacity ?? 1;
    ctx.globalAlpha = opacity;
    const hex = (fallback: string): string => {
      const raw = (style.color ?? fallback).replace('#', '');
      const expanded = raw.length === 3 ? Array.from(raw, (c) => c + c).join('') : raw;
      return /^[0-9a-fA-F]{6}$/.test(expanded) ? `#${expanded}` : fallback;
    };
    const toScreen = (point: { x: number; y: number }) =>
      pageToScreen(point, dims, rotation, scale);

    switch (annotation.kind) {
      case 'pen':
      case 'highlighter': {
        ctx.strokeStyle = hex(annotation.kind === 'highlighter' ? '#f9ab00' : '#0b57d0');
        ctx.lineWidth =
          (annotation.kind === 'highlighter' ? (style.strokeWidth ?? 8) * 3 : (style.strokeWidth ?? 2)) * scale;
        ctx.beginPath();
        annotation.points.forEach((point, index) => {
          const screen = toScreen(point);
          if (index === 0) ctx.moveTo(screen.x, screen.y);
          else ctx.lineTo(screen.x, screen.y);
        });
        ctx.stroke();
        break;
      }
      case 'rect': {
        const box = rectToCanvasBox(annotation, dims, rotation, scale);
        ctx.strokeStyle = hex('#000000');
        ctx.lineWidth = (style.strokeWidth ?? 2) * scale;
        ctx.strokeRect(box.x, box.y, box.width, box.height);
        break;
      }
      case 'whiteout': {
        const box = rectToCanvasBox(annotation, dims, rotation, scale);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(box.x, box.y, box.width, box.height);
        break;
      }
      case 'text':
      case 'comment': {
        const size = (style.fontSize ?? (annotation.kind === 'comment' ? 10 : 14)) * scale;
        ctx.fillStyle = hex('#1f1f1f');
        ctx.font = `${size}px Helvetica, Arial, sans-serif`;
        ctx.textBaseline = 'top';
        const origin = toScreen({ x: annotation.x, y: annotation.y + annotation.height });
        let y = origin.y;
        for (const line of sanitizeWinAnsi(annotation.text).split('\n')) {
          ctx.fillText(line, origin.x, y);
          y += size * 1.3;
        }
        break;
      }
      case 'stamp': {
        const size = (style.fontSize ?? 22) * scale;
        const box = rectToCanvasBox(annotation, dims, rotation, scale);
        ctx.strokeStyle = hex('#b3261e');
        ctx.lineWidth = 2 * scale;
        ctx.strokeRect(box.x, box.y, box.width, box.height);
        ctx.fillStyle = hex('#b3261e');
        ctx.font = `${size}px Helvetica, Arial, sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.fillText(sanitizeWinAnsi(annotation.text), box.x + 8 * scale, box.y + box.height / 2);
        break;
      }
      case 'signature':
      case 'image': {
        let image: HTMLImageElement | undefined = imageCache.get(annotation.dataUrl);
        if (!image) {
          image = await new Promise<HTMLImageElement | undefined>((resolve) => {
            const element = new Image();
            element.onload = () => resolve(element);
            element.onerror = () => resolve(undefined);
            element.src = annotation.dataUrl;
          });
          if (image) imageCache.set(annotation.dataUrl, image);
        }
        if (image) {
          const box = rectToCanvasBox(annotation, dims, rotation, scale);
          ctx.drawImage(image, box.x, box.y, box.width, box.height);
        }
        break;
      }
      case 'link': {
        const size = (style.fontSize ?? 12) * scale;
        const origin = toScreen({ x: annotation.x, y: annotation.y });
        ctx.fillStyle = hex('#0b57d0');
        ctx.font = `${size}px Helvetica, Arial, sans-serif`;
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(annotation.url, origin.x, origin.y);
        break;
      }
      case 'form-text':
      case 'form-check':
        // Form widgets are interactive objects — they are not part of the
        // flattened raster and are added as real AcroForm fields on the
        // vector path only.
        break;
      case 'ellipse':
      case 'arrow':
      case 'line': {
        ctx.strokeStyle = hex('#000000');
        ctx.lineWidth = (style.strokeWidth ?? 2) * scale;
        if (annotation.kind === 'ellipse') {
          const box = rectToCanvasBox(annotation, dims, rotation, scale);
          ctx.beginPath();
          ctx.ellipse(
            box.x + box.width / 2,
            box.y + box.height / 2,
            Math.max(box.width / 2, 0.5),
            Math.max(box.height / 2, 0.5),
            0,
            0,
            Math.PI * 2,
          );
          ctx.stroke();
        } else {
          const startPt = annotation.start ?? { x: annotation.x, y: annotation.y + annotation.height };
          const endPt = annotation.end ?? { x: annotation.x + annotation.width, y: annotation.y };
          const start = toScreen(startPt);
          const end = toScreen(endPt);
          ctx.beginPath();
          ctx.moveTo(start.x, start.y);
          ctx.lineTo(end.x, end.y);
          ctx.stroke();
          if (annotation.kind === 'arrow' && Math.hypot(end.x - start.x, end.y - start.y) > 0) {
            const angle = Math.atan2(end.y - start.y, end.x - start.x);
            const head = 10 * scale;
            for (const spread of [Math.PI * 0.85, -Math.PI * 0.85]) {
              ctx.beginPath();
              ctx.moveTo(end.x, end.y);
              ctx.lineTo(end.x + Math.cos(angle + spread) * head, end.y + Math.sin(angle + spread) * head);
              ctx.stroke();
            }
          }
        }
        break;
      }
    }
    ctx.globalAlpha = 1;
  }
}

/** Re-exported from the shared download helper (src/lib/download.ts). */
export { downloadBytes } from '../../lib/download';
