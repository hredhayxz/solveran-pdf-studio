import { loadPdfjs, pdfDocumentOptions } from '../../lib/pdf/pdfDocumentService';

/**
 * Discovery of the form fields a PDF already contains.
 *
 * Filled values must survive export, and pdf-lib's `copyPages` carries the
 * widget annotations but does NOT register an AcroForm in the output — so a
 * copied field cannot be re-filled or flattened. The export therefore
 * re-creates each discovered field on the matching output page, using these
 * descriptors. Rectangles come straight from pdf.js (`annotation.rect`,
 * already in un-rotated PDF user space), which is the space pdf-lib writes in.
 */

export type PdfFormFieldType = 'text' | 'checkbox' | 'radio' | 'dropdown' | 'listbox' | 'signature';

export interface PdfFormField {
  /** Fully-qualified field name; unique per document. */
  name: string;
  type: PdfFormFieldType;
  /** 1-based source page. */
  pageNumber: number;
  /** PDF user-space rectangle (origin bottom-left). */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Current value: text for text/choice, selected option for radio. */
  value: string;
  /** Checkbox state (unused for other types). */
  checked: boolean;
  /** Choices for dropdown/listbox; export values for a radio group. */
  options?: string[];
  /** Export value of THIS widget, for radio groups. */
  exportValue?: string;
  readOnly?: boolean;
}

interface RawWidget {
  subtype?: string;
  fieldType?: string;
  fieldName?: string;
  fieldValue?: unknown;
  fieldOptions?: string[];
  checkBox?: boolean;
  radioButton?: boolean;
  pushButton?: boolean;
  combo?: boolean;
  readOnly?: boolean;
  rect?: number[];
  buttonValue?: string;
}

function rectOf(raw: RawWidget): { x: number; y: number; width: number; height: number } | null {
  const rect = raw.rect;
  if (!Array.isArray(rect) || rect.length < 4) return null;
  const [x0, y0, x1, y1] = rect as [number, number, number, number];
  const x = Math.min(x0, x1);
  const y = Math.min(y0, y1);
  const width = Math.abs(x1 - x0);
  const height = Math.abs(y1 - y0);
  if (!(width > 0 && height > 0)) return null;
  return { x, y, width, height };
}

function asText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'number') return String(value);
  return '';
}

/** Read every fillable field in the document, one entry per widget. */
export async function readPdfFormFields(
  bytes: Uint8Array,
  password?: string,
): Promise<PdfFormField[]> {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument(pdfDocumentOptions(bytes, password));
  try {
    const doc = await task.promise;
    const fields: PdfFormField[] = [];

    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const annotations = (await page.getAnnotations()) as RawWidget[];
      for (const raw of annotations) {
        if (raw.subtype !== 'Widget' || raw.pushButton) continue;
        const name = raw.fieldName?.trim();
        const box = rectOf(raw);
        if (!name || !box) continue;

        const base = {
          name,
          pageNumber,
          ...box,
          ...(raw.readOnly ? { readOnly: true } : {}),
        };

        switch (raw.fieldType) {
          case 'Btn': {
            if (raw.radioButton) {
              const exportValue = raw.buttonValue ?? asText(raw.fieldValue);
              fields.push({
                ...base,
                type: 'radio',
                value: asText(raw.fieldValue),
                checked: false,
                options: exportValue ? [exportValue] : [],
                ...(exportValue ? { exportValue } : {}),
              });
            } else if (raw.checkBox) {
              const value = raw.fieldValue;
              fields.push({
                ...base,
                type: 'checkbox',
                value: asText(value),
                checked:
                  value === true ||
                  (typeof value === 'string' && value !== '' && value !== 'Off'),
              });
            }
            break;
          }
          case 'Tx':
            fields.push({
              ...base,
              type: 'text',
              value: asText(raw.fieldValue),
              checked: false,
            });
            break;
          case 'Ch':
            fields.push({
              ...base,
              type: raw.combo ? 'dropdown' : 'listbox',
              value: asText(raw.fieldValue),
              checked: false,
              ...(raw.fieldOptions ? { options: raw.fieldOptions } : {}),
            });
            break;
          case 'Sig':
            fields.push({ ...base, type: 'signature', value: '', checked: false });
            break;
          default:
            break;
        }
      }
    }
    return fields;
  } finally {
    await task.destroy().catch(() => undefined);
  }
}

/** Group radio widgets that share a field name into one logical choice. */
export function groupRadioFields(fields: PdfFormField[]): Map<string, PdfFormField[]> {
  const groups = new Map<string, PdfFormField[]>();
  for (const field of fields) {
    if (field.type !== 'radio') continue;
    groups.set(field.name, [...(groups.get(field.name) ?? []), field]);
  }
  return groups;
}