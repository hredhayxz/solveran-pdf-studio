import { beforeEach, describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { readPdfFormFields } from '../../src/features/editor/pdfFormFields';
import { exportPdf } from '../../src/features/editor/exportService';
import {
  getEditorState,
  loadDocument,
  resetEditorStore,
  setFlattenForm,
  setFormValue,
} from '../../src/features/editor/store';
import { extractAllText } from '../../src/lib/pdf/pdfDocumentService';

/**
 * Existing AcroForm fields: discovery, filling on export, and flattening.
 *
 * The document's own widgets are copied by pdf-lib but never registered in
 * the output AcroForm, so the export re-creates them from these descriptors.
 * These tests drive the whole path — read → edit → export → re-open — rather
 * than asserting on internals.
 */

async function createFormPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const form = doc.getForm();

  const name = form.createTextField('full_name');
  name.addToPage(page, { x: 60, y: 760, width: 240, height: 20 });

  const agree = form.createCheckBox('agree');
  agree.addToPage(page, { x: 60, y: 720, width: 18, height: 18 });

  const plan = form.createRadioGroup('plan');
  plan.addOptionToPage('basic', page, { x: 60, y: 680, width: 18, height: 18 });
  plan.addOptionToPage('pro', page, { x: 100, y: 680, width: 18, height: 18 });

  const country = form.createDropdown('country');
  country.addOptions(['BD', 'US', 'GB']);
  country.addToPage(page, { x: 60, y: 640, width: 160, height: 20 });

  form.updateFieldAppearances(font);
  return doc.save();
}

describe('readPdfFormFields', () => {
  it('discovers text, checkbox, radio and dropdown fields', async () => {
    const fields = await readPdfFormFields(await createFormPdf());
    const names = fields.map((field) => field.name);
    expect(names).toContain('full_name');
    expect(names).toContain('agree');
    expect(names).toContain('country');
    expect(fields.filter((field) => field.name === 'plan')).toHaveLength(2);

    const text = fields.find((field) => field.name === 'full_name')!;
    expect(text.type).toBe('text');
    expect(text.pageNumber).toBe(1);
    expect(text.width).toBeGreaterThan(100);

    expect(fields.find((field) => field.name === 'agree')!.type).toBe('checkbox');
    expect(fields.find((field) => field.name === 'country')!.type).toBe('dropdown');
    for (const field of fields.filter((entry) => entry.name === 'plan')) {
      expect(field.type).toBe('radio');
    }
  });

  it('returns an empty list for a document without a form', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    await expect(readPdfFormFields(await doc.save())).resolves.toEqual([]);
  });
});

describe('filling existing fields on export', () => {
  beforeEach(() => {
    resetEditorStore();
  });

  it('writes the edited values into the exported AcroForm', async () => {
    await loadDocument(await createFormPdf(), 'form.pdf');
    const state = getEditorState();
    expect(state.formFields.length).toBeGreaterThanOrEqual(4);

    setFormValue('full_name', 'Alhaz Hredhay');
    setFormValue('agree', true);
    setFormValue('plan', 'pro');
    setFormValue('country', 'US');

    const { bytes } = await exportPdf();
    const out = await PDFDocument.load(bytes);
    const form = out.getForm();

    expect(form.getTextField('full_name').getText()).toBe('Alhaz Hredhay');
    expect(form.getCheckBox('agree').isChecked()).toBe(true);
    expect(form.getRadioGroup('plan').getSelected()).toBe('pro');
    expect(form.getDropdown('country').getSelected()).toEqual(['US']);
  });

  it('flattens the form into the page when asked', async () => {
    await loadDocument(await createFormPdf(), 'form.pdf');
    setFormValue('full_name', 'Alhaz Hredhay');
    setFlattenForm(true);

    const { bytes } = await exportPdf();
    const out = await PDFDocument.load(bytes);
    expect(out.getForm().getFields()).toHaveLength(0);

    // The value survives as page content, not as a field.
    const texts = await extractAllText(bytes);
    expect(texts.join(' ')).toContain('Alhaz Hredhay');
  });

  it('ignores values for names the document does not have', async () => {
    await loadDocument(await createFormPdf(), 'form.pdf');
    setFormValue('not_a_field', 'ignored');
    expect(getEditorState().formValues.not_a_field).toBeUndefined();
  });
});