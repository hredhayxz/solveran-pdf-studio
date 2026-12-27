// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EditorToolbar } from '../../src/features/editor/EditorToolbar';
import { InspectorPanel } from '../../src/features/editor/InspectorPanel';
import { SignatureDialog } from '../../src/features/editor/SignatureDialog';
import {
  addAnnotation,
  getEditorState,
  selectAnnotation,
  loadDocument,
  resetEditorStore,
  setTool,
} from '../../src/features/editor/store';
import { makeAnnotationForTests } from '../../src/features/editor/exportService';
import { listSignatures, resetSignatureVault } from '../../src/features/editor/signatureVault';
import { createSimplePdf } from '../utils/pdfFixtures';
import type { ToolId } from '../../src/features/editor/types';

/** pdf.js fake-worker boot under vitest can exceed the 5 s default. */
const BOOT_TIMEOUT = { timeout: 30_000 };

const TOOL_LABELS: readonly [ToolId, string][] = [
  ['select', 'Select'],
  ['text', 'Add text'],
  ['whiteout', 'Whiteout'],
  ['pen', 'Draw'],
  ['highlighter', 'Highlight'],
  ['rect', 'Rectangle'],
  ['ellipse', 'Ellipse'],
  ['arrow', 'Arrow'],
  ['line', 'Line'],
  ['redact', 'Redact'],
  ['signature', 'Signature'],
  ['stamp', 'Stamp'],
  ['image', 'Insert image'],
  ['comment', 'Comment'],
  ['link', 'Add link'],
  ['form-text', 'Text field'],
  ['form-check', 'Checkbox'],
  ['form-radio', 'Radio group'],
  ['form-select', 'Dropdown'],
];

async function loadFixture(pageCount = 2): Promise<string> {
  await loadDocument(await createSimplePdf(pageCount), 'fixture.pdf');
  const document = getEditorState().document;
  expect(document).not.toBeNull();
  return document!.pages[0]!.id;
}

describe('EditorToolbar', () => {
  beforeEach(() => {
    resetEditorStore();
    resetSignatureVault();
  });

  it('renders all nineteen tool buttons with exact accessible names', () => {
    render(<EditorToolbar />);
    for (const [, label] of TOOL_LABELS) {
      expect(screen.getByRole('button', { name: label }), label).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Export PDF' })).toBeInTheDocument();
  });

  it('clicking a tool button switches the active tool in the store', () => {
    render(<EditorToolbar />);
    expect(getEditorState().tool).toBe('select');

    fireEvent.click(screen.getByRole('button', { name: 'Draw' }));
    expect(getEditorState().tool).toBe('pen');

    fireEvent.click(screen.getByRole('button', { name: 'Text field' }));
    expect(getEditorState().tool).toBe('form-text');

    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    expect(getEditorState().tool).toBe('select');
  });

  it('typing in the inspector updates the annotation and the rendered value', async () => {
    const pageId = await loadFixture(1);
    addAnnotation(pageId, {
      id: 'text-edit-target',
      kind: 'text',
      createdAt: 0,
      x: 40,
      y: 700,
      width: 160,
      height: 28,
      text: 'original',
    } as never);
    act(() => selectAnnotation('text-edit-target'));

    render(<InspectorPanel />);
    const field = screen.getByLabelText('Annotation text') as HTMLTextAreaElement;
    expect(field.value).toBe('original');

    fireEvent.change(field, { target: { value: 'rewritten' } });
    expect(field.value).toBe('rewritten');
    expect((getEditorState().document!.pages[0]!.annotations[0] as { text: string }).text).toBe('rewritten');
  });

  it('shows a Forms button only when the document has form fields, and edits flow to the store', async () => {
    const { PDFDocument, StandardFonts } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    const page = doc.addPage([595, 842]);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const form = doc.getForm();
    const field = form.createTextField('full_name');
    field.addToPage(page, { x: 60, y: 760, width: 240, height: 20 });
    form.updateFieldAppearances(font);

    await loadDocument(await doc.save(), 'form.pdf');
    render(<EditorToolbar />);

    const button = screen.getByRole('button', { name: /Form fields \(1\)/ });
    fireEvent.click(button);

    const dialog = await screen.findByTestId('form-fields-dialog');
    expect(dialog).toBeInTheDocument();
    const input = screen.getByLabelText('full_name');
    fireEvent.change(input, { target: { value: 'Alhaz' } });
    expect(getEditorState().formValues.full_name).toBe('Alhaz');

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByTestId('form-fields-dialog')).toBeNull();
  });

  it('the active tool button carries the filled primary style', () => {
    render(<EditorToolbar />);
    const selectButton = screen.getByRole('button', { name: 'Select' });
    expect(selectButton.getAttribute('aria-pressed')).toBe('true');
    expect(selectButton.className).toContain('bg-primary');

    fireEvent.click(screen.getByRole('button', { name: 'Highlight' }));
    const highlightButton = screen.getByRole('button', { name: 'Highlight' });
    expect(highlightButton.getAttribute('aria-pressed')).toBe('true');
    expect(highlightButton.className).toContain('bg-primary');
    expect(selectButton.className).not.toContain('bg-primary');
  });

  it('undo and redo availability flips as annotations are added and undone', BOOT_TIMEOUT, async () => {
    const pageId = await loadFixture(2);
    render(<EditorToolbar />);

    const undoButton = screen.getByRole('button', { name: 'Undo' });
    const redoButton = screen.getByRole('button', { name: 'Redo' });
    expect(undoButton).toBeDisabled();
    expect(redoButton).toBeDisabled();

    act(() => {
      addAnnotation(pageId, makeAnnotationForTests({ kind: 'text', text: 'History marker' }));
    });
    expect(undoButton).toBeEnabled();
    expect(redoButton).toBeDisabled();
    expect(pageAnnotations().length).toBe(1);

    fireEvent.click(undoButton);
    expect(redoButton).toBeEnabled();
    expect(undoButton).toBeDisabled();
    expect(pageAnnotations().length).toBe(0);

    fireEvent.click(redoButton);
    expect(pageAnnotations().length).toBe(1);
  });

  it('zoom buttons update the store zoom and the percentage readout', () => {
    render(<EditorToolbar />);
    const readout = screen.getByTestId('zoom-level');
    expect(readout).toHaveTextContent('100%');
    expect(getEditorState().zoom).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(getEditorState().zoom).toBe(1.25);
    expect(readout).toHaveTextContent('125%');

    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(getEditorState().zoom).toBe(0.75);
    expect(readout).toHaveTextContent('75%');

    // Fit width requests a fit pass (the canvas stage computes the actual
    // zoom from the container width — no canvas in jsdom, so only the
    // request token is observable here).
    const tokenBefore = getEditorState().fitToken;
    fireEvent.click(screen.getByRole('button', { name: 'Fit width' }));
    expect(getEditorState().fitToken).toBe(tokenBefore + 1);
  });

  it('ctrl+z and ctrl+shift+z drive undo and redo from the keyboard', BOOT_TIMEOUT, async () => {
    const pageId = await loadFixture(2);
    render(<EditorToolbar />);
    act(() => {
      addAnnotation(pageId, makeAnnotationForTests({ kind: 'rect' }));
    });
    expect(pageAnnotations().length).toBe(1);

    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, cancelable: true }),
      );
    });
    expect(pageAnnotations().length).toBe(0);

    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Z', ctrlKey: true, shiftKey: true, cancelable: true }),
      );
    });
    expect(pageAnnotations().length).toBe(1);
  });
});

function pageAnnotations() {
  return getEditorState().document!.pages[0]!.annotations;
}

describe('InspectorPanel', () => {
  beforeEach(() => {
    resetEditorStore();
    resetSignatureVault();
  });

  it('shows the empty state without a selection', () => {
    render(<InspectorPanel />);
    expect(screen.getByTestId('inspector-empty')).toHaveTextContent(
      'Select an annotation to edit its properties',
    );
    expect(screen.queryByRole('button', { name: 'Delete annotation' })).toBeNull();
  });

  it('hints at page placement while the stamp tool is active', () => {
    setTool('stamp');
    render(<InspectorPanel />);
    expect(screen.getByTestId('inspector-empty')).toHaveTextContent(/Stamp tool is active/);
  });

  it('edits a seeded text annotation through the textarea', BOOT_TIMEOUT, async () => {
    const pageId = await loadFixture(2);
    render(<InspectorPanel />);
    act(() => {
      addAnnotation(pageId, makeAnnotationForTests({ kind: 'text', text: 'Hello doc' }));
    });

    const textarea = screen.getByLabelText('Annotation text') as HTMLTextAreaElement;
    expect(textarea.value).toBe('Hello doc');

    fireEvent.change(textarea, { target: { value: 'Updated text' } });
    expect(pageAnnotations()[0]).toMatchObject({ kind: 'text', text: 'Updated text' });
  });

  it('geometry readout reports rounded page coordinates', BOOT_TIMEOUT, async () => {
    const pageId = await loadFixture(2);
    render(<InspectorPanel />);
    act(() => {
      addAnnotation(
        pageId,
        makeAnnotationForTests({ kind: 'rect', x: 10.4, y: 20.6, width: 100.5, height: 30.2 }),
      );
    });

    const readout = screen.getByTestId('annotation-geometry');
    expect(readout).toHaveTextContent('x 10');
    expect(readout).toHaveTextContent('y 21');
    expect(readout).toHaveTextContent('w 101');
    expect(readout).toHaveTextContent('h 30');
  });

  it('delete button removes the annotation from the store', BOOT_TIMEOUT, async () => {
    const pageId = await loadFixture(2);
    render(<InspectorPanel />);
    act(() => {
      addAnnotation(pageId, makeAnnotationForTests({ kind: 'highlighter', points: [{ x: 0, y: 0 }] }));
    });

    expect(pageAnnotations().length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Delete annotation' }));

    expect(pageAnnotations().length).toBe(0);
    expect(getEditorState().selectedAnnotationId).toBeNull();
    expect(screen.getByTestId('inspector-empty')).toBeInTheDocument();
  });

  it('exposes typography and color controls for text annotations and records undo history', BOOT_TIMEOUT, async () => {
    const pageId = await loadFixture(1);
    const onClose = vi.fn();
    render(<InspectorPanel onClose={onClose} />);
    act(() => {
      addAnnotation(pageId, makeAnnotationForTests({ kind: 'text', text: 'Styled text' }));
    });

    fireEvent.change(screen.getByLabelText('Font family'), { target: { value: 'courier' } });
    expect(pageAnnotations()[0]?.style?.fontFamily).toBe('courier');

    fireEvent.click(screen.getByRole('button', { name: 'Color: Red' }));
    expect(pageAnnotations()[0]?.style?.color).toBe('#B3261E');

    fireEvent.click(screen.getByRole('button', { name: 'Close inspector' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('SignatureDialog', () => {
  beforeEach(() => {
    resetEditorStore();
    resetSignatureVault();
  });

  it('opens with dialog semantics, a clear button, and a disabled save', () => {
    const onClose = vi.fn();
    render(<SignatureDialog onClose={onClose} />);

    const dialog = screen.getByTestId('signature-dialog');
    expect(dialog).toHaveAttribute('role', 'dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-label', 'Signature pad');
    expect(screen.getByTestId('clear-signature')).toBeInTheDocument();
    expect(screen.getByTestId('signature-name')).toHaveValue('My signature');
    expect(screen.getByTestId('save-signature')).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('uploading a PNG saves a vault entry under the typed name and closes', BOOT_TIMEOUT, async () => {
    const onClose = vi.fn();
    render(<SignatureDialog onClose={onClose} />);

    fireEvent.click(screen.getByRole('tab', { name: 'Upload' }));
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const file = new File([png], 'sig.png', { type: 'image/png' });
    const input = screen.getByLabelText('Upload signature image') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    const save = screen.getByTestId('save-signature');
    await waitFor(() => expect(save).toBeEnabled());

    fireEvent.change(screen.getByTestId('signature-name'), { target: { value: 'Sig PNG' } });
    fireEvent.click(save);

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    const saved = await listSignatures();
    const entry = saved.find((candidate) => candidate.name === 'Sig PNG');
    expect(entry).toBeDefined();
    expect(entry!.dataUrl.startsWith('data:image/png')).toBe(true);
    // Saving also arms placement for the very next page click.
    expect(window.localStorage.getItem('solveran-last-signature')).toBe(entry!.dataUrl);
  });

  it('reusing a saved signature stores its DATA URL, not its vault id', async () => {
    const onClose = vi.fn();
    const { container } = render(<SignatureDialog onClose={onClose} />);

    fireEvent.click(screen.getByRole('tab', { name: 'Upload' }));
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    fireEvent.change(screen.getByLabelText('Upload signature image'), {
      target: { files: [new File([png], 'sig.png', { type: 'image/png' })] },
    });
    const save = screen.getByTestId('save-signature');
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

    // Re-open: the saved entry is offered for one-click reuse.
    const reopened = render(<SignatureDialog onClose={vi.fn()} />);
    const useButton = await screen.findByRole('button', { name: /^Use signature / });
    fireEvent.click(useButton);

    const stored = window.localStorage.getItem('solveran-last-signature');
    expect(stored).not.toBeNull();
    // The canvas reads this value as an <img src>, so an id would render
    // nothing at all — the regression this pins.
    expect(stored!.startsWith('data:image/')).toBe(true);
    expect(stored).not.toContain('sig-');
    reopened.unmount();
    container.remove();
  });
});
