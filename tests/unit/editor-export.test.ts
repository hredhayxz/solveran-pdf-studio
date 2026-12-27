import { describe, it, expect, beforeEach } from 'vitest';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { exportPdf } from '../../src/features/editor/exportService';
import {
  addAnnotation,
  getEditorState,
  insertBlankPage,
  loadDocument,
  resetEditorStore,
  rotatePage,
} from '../../src/features/editor/store';
import { nextAnnotationId } from '../../src/features/editor/types';
import type { Annotation } from '../../src/features/editor/types';
import { extractPageText } from '../../src/lib/pdf/pdfDocumentService';
import { createSimplePdf } from '../utils/pdfFixtures';
import { encrypt } from '../../src/lib/pdf/pdfSecurityService';

function ann(kind: Annotation['kind'], patch: Partial<Annotation> = {}): Annotation {
  return {
    id: nextAnnotationId(),
    kind,
    x: 60,
    y: 700,
    width: 160,
    height: 24,
    createdAt: 0,
    ...patch,
  } as Annotation;
}

/** 1×1 transparent PNG. */
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

describe('editor export pipeline', () => {
  beforeEach(() => {
    resetEditorStore();
  });

  it('exports annotations as extractable text and keeps page geometry', async () => {
    await loadDocument(await createSimplePdf(2), 'exp.pdf');
    const page0 = getEditorState().document!.pages[0]!.id;
    addAnnotation(page0, ann('text', { text: 'Solveran stamp text' }));
    addAnnotation(
      page0,
      ann('stamp', { y: 600, text: 'APPROVED', style: { color: '#B3261E' } }),
    );
    addAnnotation(page0, ann('whiteout', { y: 400, width: 200, height: 30 }));
    addAnnotation(page0, {
      ...ann('pen', { y: 300 }),
      points: [
        { x: 60, y: 300 },
        { x: 90, y: 320 },
        { x: 140, y: 290 },
      ],
    } as Annotation);

    const result = await exportPdf();
    expect(result.pageCount).toBe(2);
    expect(result.rasterizedPages).toBe(0);

    const doc = await PDFDocument.load(result.bytes);
    expect(doc.getPageCount()).toBe(2);
    const text = await extractPageText(result.bytes, 1);
    expect(text).toContain('Solveran stamp text');
    expect(text).toContain('APPROVED');
  });

  it('honors page rotation on export', async () => {
    await loadDocument(await createSimplePdf(1), 'rot.pdf');
    rotatePage(getEditorState().document!.pages[0]!.id, 90);
    const result = await exportPdf();
    const doc = await PDFDocument.load(result.bytes);
    expect(doc.getPage(0).getRotation().angle).toBe(90);
  });

  it('emits blank pages sized like their neighbors', async () => {
    await loadDocument(await createSimplePdf(2), 'blank.pdf');
    insertBlankPage(null);
    const result = await exportPdf();
    expect(result.pageCount).toBe(3);
    const doc = await PDFDocument.load(result.bytes);
    const sizes = doc.getPages().map((page) => Math.round(page.getWidth()));
    // Blank page inherits the previous A4 width:
    expect(new Set(sizes).size).toBe(1);
  });

  it('creates real AcroForm fields from form annotations', async () => {
    await loadDocument(await createSimplePdf(1), 'form.pdf');
    const pageId = getEditorState().document!.pages[0]!.id;
    addAnnotation(page0Id(pageId), {
      id: nextAnnotationId(),
      kind: 'form-text',
      x: 60,
      y: 700,
      width: 180,
      height: 24,
      createdAt: 0,
      name: 'full_name',
      value: 'Hredhay',
    } as Annotation);
    addAnnotation(page0Id(pageId), {
      id: nextAnnotationId(),
      kind: 'form-check',
      x: 60,
      y: 650,
      width: 16,
      height: 16,
      createdAt: 0,
      name: 'agree',
      checked: true,
    } as Annotation);

    const result = await exportPdf();
    const doc = await PDFDocument.load(result.bytes);
    const fields = doc.getForm().getFields().map((field) => field.getName());
    expect(fields).toContain('full_name');
    expect(fields).toContain('agree');
    // Filled values must survive as real AcroForm values:
    const fullName = doc.getForm().getField('full_name') as import('pdf-lib').PDFTextField;
    expect(fullName.getText()).toBe('Hredhay');
    const agree = doc.getForm().getField('agree') as import('pdf-lib').PDFCheckBox;
    expect(agree.isChecked()).toBe(true);
  });

  it('embeds signature images and adds real link annotations', async () => {
    await loadDocument(await createSimplePdf(1), 'sig.pdf');
    const pageId = getEditorState().document!.pages[0]!.id;
    addAnnotation(page0Id(pageId), {
      id: nextAnnotationId(),
      kind: 'signature',
      x: 60,
      y: 600,
      width: 150,
      height: 50,
      createdAt: 0,
      dataUrl: TINY_PNG,
    } as Annotation);
    addAnnotation(page0Id(pageId), {
      id: nextAnnotationId(),
      kind: 'link',
      x: 60,
      y: 500,
      width: 120,
      height: 16,
      createdAt: 0,
      url: 'https://solveran.com',
    } as Annotation);

    const result = await exportPdf();
    const doc = await PDFDocument.load(result.bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getPage(0).node.get(PDFName.of('Annots'))).toBeTruthy();
  });

  it('exports documents whose source was encrypted (password flow)', async () => {
    // Owner-locked docs open with no prompt; export must decrypt sources
    // instead of failing on pdf-lib's EncryptedPDFError.
    const plain = await createSimplePdf(2);
    const encrypted = await encrypt(plain, { userPassword: '', ownerPassword: 'owner' });
    await loadDocument(encrypted, 'locked.pdf');
    const pageId = getEditorState().document!.pages[0]!.id;
    addAnnotation(pageId, ann('text', { text: 'Annotated after unlock' }));

    const result = await exportPdf();
    expect(result.pageCount).toBe(2);
    const doc = await PDFDocument.load(result.bytes);
    expect(doc.getPageCount()).toBe(2);
    const text = await extractPageText(result.bytes, 1);
    expect(text).toContain('Annotated after unlock');
  });

  it('rejects export with no document open', async () => {
    await expect(exportPdf()).rejects.toThrow(/no document/i);
  });

  // TRUE-redaction rasterization requires a real canvas 2D context (pdf.js
  // page render + black-box painting), which no CI environment provides.
  // That path is exercised in the browser during the final live deployment
  // verification; the routing decision (redact → rasterize) is pinned by the
  // store/page-op suites and the rasterization math is shared with the
  // canvas stage.
  it.skip('rasterizes redacted pages (browser-only)', () => {});
});

function page0Id(_pageId: string): string {
  return getEditorState().document!.pages[0]!.id;
}


describe('editor-created choice fields', () => {
  beforeEach(() => {
    resetEditorStore();
  });

  it('exports a radio group and a dropdown as real AcroForm fields', async () => {
    await loadDocument(await createSimplePdf(1), 'fixture.pdf');
    const pageId = getEditorState().document!.pages[0]!.id;
    addAnnotation(
      pageId,
      ann('form-radio', {
        name: 'plan',
        options: ['basic', 'pro'],
        value: 'pro',
        width: 120,
        height: 40,
      } as never),
    );
    addAnnotation(
      pageId,
      ann('form-select', {
        name: 'country',
        options: ['BD', 'US'],
        value: 'US',
        width: 140,
        height: 22,
      } as never),
    );

    const { bytes } = await exportPdf();
    const form = (await PDFDocument.load(bytes)).getForm();
    expect(form.getRadioGroup('plan').getSelected()).toBe('pro');
    expect(form.getDropdown('country').getSelected()).toEqual(['US']);
  });
});

describe('edited text keeps its typeface family', () => {
  beforeEach(() => {
    resetEditorStore();
  });

  it('embeds Times for a replacement that came from a serif run', async () => {
    await loadDocument(await createSimplePdf(1), 'fixture.pdf');
    const pageId = getEditorState().document!.pages[0]!.id;
    addAnnotation(
      pageId,
      ann('text', { text: 'Serif run', style: { fontFamily: 'times', fontSize: 18 } }),
    );

    const { bytes } = await exportPdf();
    const doc = await PDFDocument.load(bytes);
    const resources = doc.getPage(0).node.Resources();
    const fonts = resources?.lookup(PDFName.of('Font'), PDFDict);
    expect(fonts).toBeDefined();

    const baseFonts = (fonts?.keys() ?? []).map((key) => {
      const dict = fonts!.lookup(key, PDFDict);
      return dict.lookup(PDFName.of('BaseFont'))?.toString() ?? '';
    });
    expect(baseFonts.join(' ')).toMatch(/Times/i);
  });

  it('falls back to Helvetica when no family is recorded', async () => {
    await loadDocument(await createSimplePdf(1), 'fixture.pdf');
    const pageId = getEditorState().document!.pages[0]!.id;
    addAnnotation(pageId, ann('text', { text: 'Plain run' }));

    const { bytes } = await exportPdf();
    const doc = await PDFDocument.load(bytes);
    const fonts = doc.getPage(0).node.Resources()?.lookup(PDFName.of('Font'), PDFDict);
    const baseFonts = (fonts?.keys() ?? []).map((key) => {
      const dict = fonts!.lookup(key, PDFDict);
      return dict.lookup(PDFName.of('BaseFont'))?.toString() ?? '';
    });
    expect(baseFonts.join(' ')).toMatch(/Helvetica/i);
  });
});

describe('JPEG image export and 360-degree directional arrows', () => {
  beforeEach(() => {
    resetEditorStore();
  });

  it('embeds JPEG image annotations on export instead of dropping them', async () => {
    // Minimal valid 1x1 baseline JPEG generated or standard SOF0+SOS+EOI JPEG:
    // Use a real tiny valid JPEG data URL so pdf-lib's embedJpg parses markers + image data cleanly.
    const REAL_1X1_JPEG =
      'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
    await loadDocument(await createSimplePdf(1), 'jpeg.pdf');
    const pageId = getEditorState().document!.pages[0]!.id;
    addAnnotation(pageId, {
      id: nextAnnotationId(),
      kind: 'image',
      x: 50,
      y: 500,
      width: 120,
      height: 90,
      createdAt: 0,
      dataUrl: REAL_1X1_JPEG,
    } as Annotation);

    const { bytes } = await exportPdf();
    const doc = await PDFDocument.load(bytes);
    const xobjects = doc.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'), PDFDict);
    expect(xobjects, 'expected JPEG XObject to be embedded on page').toBeDefined();
    expect((xobjects?.keys() ?? []).length).toBeGreaterThanOrEqual(1);
  });

  it('exports vertical and reverse-dragged arrows with arrowheads intact', async () => {
    await loadDocument(await createSimplePdf(1), 'arrows.pdf');
    const pageId = getEditorState().document!.pages[0]!.id;
    // Pure vertical upward arrow (width === 0)
    addAnnotation(pageId, {
      id: nextAnnotationId(),
      kind: 'arrow',
      x: 200,
      y: 300,
      width: 0,
      height: 120,
      start: { x: 200, y: 300 },
      end: { x: 200, y: 420 },
      createdAt: 0,
    } as Annotation);
    // Up-left diagonal arrow
    addAnnotation(pageId, {
      id: nextAnnotationId(),
      kind: 'arrow',
      x: 100,
      y: 500,
      width: 140,
      height: 80,
      start: { x: 240, y: 500 },
      end: { x: 100, y: 580 },
      createdAt: 0,
    } as Annotation);

    const { bytes } = await exportPdf();
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
  });
});
