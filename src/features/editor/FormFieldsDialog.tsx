import { useEffect, useMemo } from 'react';
import { Icon } from '../../components/icons';
import { setFlattenForm, setFormValue, useEditor } from './store';
import type { PdfFormField } from './pdfFormFields';

/**
 * Form panel: fill the AcroForm fields the document already had, and choose
 * whether export keeps them as fields or flattens them into the page.
 *
 * Radio groups arrive as one widget per option sharing a field name, so they
 * are collapsed into a single control here — the same way the export
 * re-creates them as one group.
 */

export function FormFieldsDialog({ onClose }: { onClose: () => void }) {
  const { formFields, formValues, flattenForm } = useEditor();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const byPage = useMemo(() => {
    const pages = new Map<number, PdfFormField[]>();
    for (const field of formFields) {
      if (field.type === 'radio') {
        // Only the first widget of a radio group gets a control.
        const existing = pages.get(field.pageNumber) ?? [];
        if (existing.some((entry) => entry.type === 'radio' && entry.name === field.name)) continue;
        pages.set(field.pageNumber, [...existing, field]);
        continue;
      }
      pages.set(field.pageNumber, [...(pages.get(field.pageNumber) ?? []), field]);
    }
    return [...pages.entries()].sort((a, b) => a[0] - b[0]);
  }, [formFields]);

  const radioOptions = (field: PdfFormField): string[] =>
    formFields
      .filter((entry) => entry.type === 'radio' && entry.name === field.name)
      .map((entry) => entry.exportValue ?? entry.value)
      .filter((value): value is string => Boolean(value));

  const total = formFields.filter((field) => field.type !== 'radio').length +
    new Set(formFields.filter((field) => field.type === 'radio').map((field) => field.name)).size;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Form fields"
      data-testid="form-fields-dialog"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-6"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-outline-variant bg-surface sm:rounded-2xl"
      >
        <header className="flex items-center gap-3 border-b border-outline-variant bg-surface-container-low px-5 py-4">
          <Icon name="tool-form-text" size={20} />
          <div className="min-w-0">
            <h2 className="text-base font-semibold">Form fields</h2>
            <p className="text-xs text-on-surface-variant">
              {total} field{total === 1 ? '' : 's'} in this document — values are written into
              the PDF on export.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close form fields"
            onClick={onClose}
            className="m3-state ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
          >
            <Icon name="close" size={18} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {total === 0 && (
            <p className="text-sm text-on-surface-variant">
              This PDF has no fillable form fields.
            </p>
          )}

          {byPage.map(([pageNumber, fields]) => (
            <section key={pageNumber} className="mb-5">
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-on-surface-variant">
                Page {pageNumber}
              </h3>
              <div className="flex flex-col gap-3">
                {fields.map((field) => {
                  const value = formValues[field.name];
                  if (field.type === 'signature') {
                    return (
                      <p key={field.name} className="text-sm text-on-surface-variant">
                        Signature field “{field.name}” — signatures cannot be typed here.
                      </p>
                    );
                  }
                  if (field.type === 'checkbox') {
                    return (
                      <label key={field.name} className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={value === true}
                          disabled={field.readOnly}
                          onChange={(event) => setFormValue(field.name, event.target.checked)}
                          className="h-5 w-5 accent-[var(--md-sys-primary)]"
                        />
                        <span className="text-sm">{field.name}</span>
                      </label>
                    );
                  }
                  if (field.type === 'radio') {
                    const options = radioOptions(field);
                    return (
                      <label key={field.name} className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium uppercase tracking-wide text-on-surface-variant">
                          {field.name}
                        </span>
                        <select
                          value={String(value ?? '')}
                          disabled={field.readOnly}
                          onChange={(event) => setFormValue(field.name, event.target.value)}
                          className="h-11 rounded-md border border-outline-variant bg-surface px-3 text-sm"
                        >
                          <option value="">—</option>
                          {options.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </label>
                    );
                  }
                  if (field.type === 'dropdown' || field.type === 'listbox') {
                    return (
                      <label key={field.name} className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium uppercase tracking-wide text-on-surface-variant">
                          {field.name}
                        </span>
                        <select
                          value={String(value ?? '')}
                          disabled={field.readOnly}
                          onChange={(event) => setFormValue(field.name, event.target.value)}
                          className="h-11 rounded-md border border-outline-variant bg-surface px-3 text-sm"
                        >
                          <option value="">—</option>
                          {(field.options ?? []).map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </label>
                    );
                  }
                  return (
                    <label key={field.name} className="flex flex-col gap-1.5">
                      <span className="text-xs font-medium uppercase tracking-wide text-on-surface-variant">
                        {field.name}
                      </span>
                      <input
                        type="text"
                        value={String(value ?? '')}
                        disabled={field.readOnly}
                        onChange={(event) => setFormValue(field.name, event.target.value)}
                        className="h-11 rounded-md border border-outline-variant bg-surface px-3 text-sm"
                      />
                    </label>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant bg-surface-container-low px-5 py-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={flattenForm}
              onChange={(event) => setFlattenForm(event.target.checked)}
              className="h-4 w-4 accent-[var(--md-sys-primary)]"
            />
            Flatten form on export
          </label>
          <button
            type="button"
            onClick={onClose}
            className="m3-state inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-medium text-on-primary"
          >
            Done
          </button>
        </footer>
      </div>
    </div>
  );
}