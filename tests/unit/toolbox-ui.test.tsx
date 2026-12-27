// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ToolsWorkspace } from '../../src/features/tools/ToolsWorkspace';
import { TOOLBOX_TOOLS } from '../../src/features/tools/catalog';
import { createSimplePdf } from '../utils/pdfFixtures';

/**
 * Toolbox surface tests: every catalogue entry must actually open, the run
 * button must stay disabled until its inputs are valid, invalid ranges must
 * surface a readable error instead of a throw, and a successful run must hand
 * the user a Save affordance for the produced file.
 */

const LONG = 30_000;

/**
 * jsdom's File lacks `arrayBuffer()`, which every real browser provides — the
 * component's contract is exactly `{ name, arrayBuffer() }`, so the stand-in
 * implements that rather than weakening the component.
 */
function pdfFile(bytes: Uint8Array, name = 'fixture.pdf'): File {
  return {
    name,
    type: 'application/pdf',
    size: bytes.length,
    arrayBuffer: async () => bytes.buffer.slice(0) as ArrayBuffer,
  } as unknown as File;
}

async function pick(input: HTMLElement, file: File): Promise<void> {
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() => expect(screen.getByTestId('tool-file-list')).toBeInTheDocument(), {
    timeout: LONG,
  });
}

describe('ToolsWorkspace', () => {
  const createObjectURL = vi.fn(() => 'blob:mock');
  const revokeObjectURL = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
  });

  it('opens on the Unlock tool and lists every toolbox entry', () => {
    render(<ToolsWorkspace />);
    expect(screen.getByRole('heading', { name: 'Unlock PDF' })).toBeInTheDocument();
    for (const tool of TOOLBOX_TOOLS) {
      expect(screen.getAllByRole('button', { name: tool.name }).length).toBeGreaterThanOrEqual(1);
    }
  });

  it('honours the requested initial tool', () => {
    const { rerender } = render(<ToolsWorkspace initialTool="compress" />);
    expect(screen.getByRole('heading', { name: 'Compress PDF' })).toBeInTheDocument();
    rerender(<ToolsWorkspace initialTool="pdf-to-images" />);
    expect(screen.getByRole('heading', { name: 'PDF → Images' })).toBeInTheDocument();
  });

  it('switches panels from the tool rail', () => {
    render(<ToolsWorkspace />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Split PDF' })[0]!);
    expect(screen.getByRole('heading', { name: 'Split PDF' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Watermark' })[0]!);
    expect(screen.getByRole('heading', { name: 'Watermark' })).toBeInTheDocument();
  });

  it('keeps the run button disabled until a file is chosen', () => {
    render(<ToolsWorkspace initialTool="compress" />);
    expect(screen.getByTestId('compress-run')).toBeDisabled();
  });

  it('disables Protect until a password is typed', async () => {
    render(<ToolsWorkspace initialTool="protect" />);
    await pick(screen.getByTestId('tool-file-input'), pdfFile(await createSimplePdf(1)));
    const run = screen.getByTestId('protect-run');
    expect(run).toBeDisabled();
    fireEvent.change(screen.getByTestId('protect-user-password'), {
      target: { value: 'secret' },
    });
    expect(run).toBeEnabled();
  });

  it('shows a readable error for an invalid page range', async () => {
    render(<ToolsWorkspace initialTool="split" />);
    await pick(screen.getByTestId('tool-file-input'), pdfFile(await createSimplePdf(5)));
    fireEvent.change(screen.getByTestId('split-ranges'), { target: { value: '5-2' } });
    fireEvent.click(screen.getByTestId('split-run'));
    const alert = await screen.findByRole('alert', {}, { timeout: LONG });
    expect(alert).toHaveTextContent(/reversed/i);
  });

  it('runs a split and offers the produced archive for download', async () => {
    render(<ToolsWorkspace initialTool="split" />);
    await pick(screen.getByTestId('tool-file-input'), pdfFile(await createSimplePdf(5)));
    fireEvent.change(screen.getByTestId('split-ranges'), { target: { value: '1-2, 4' } });
    fireEvent.click(screen.getByTestId('split-run'));

    const results = await screen.findByTestId('tool-results', {}, { timeout: LONG });
    expect(results).toHaveTextContent(/\.zip/);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(createObjectURL).toHaveBeenCalled();
  }, LONG);

  it('extracts a single page range as a plain PDF', async () => {
    render(<ToolsWorkspace initialTool="extract" />);
    await pick(screen.getByTestId('tool-file-input'), pdfFile(await createSimplePdf(6)));
    fireEvent.change(screen.getByTestId('extract-ranges'), { target: { value: '3, 1' } });
    fireEvent.click(screen.getByTestId('extract-run'));

    const results = await screen.findByTestId('tool-results', {}, { timeout: LONG });
    expect(results).toHaveTextContent('fixture-p3-1.pdf');
  }, LONG);

  it('offers OCR that always saves a searchable PDF and stays disabled until a file is picked', () => {
    render(<ToolsWorkspace initialTool="ocr" />);
    expect(screen.getByRole('heading', { name: 'OCR' })).toBeInTheDocument();
    expect(screen.queryByText(/Plain text/)).toBeNull();
    expect(screen.getByText(/searchable PDF/i)).toBeInTheDocument();
    expect(screen.getByTestId('ocr-run')).toBeDisabled();
  });

  it('reports a wrong unlock password without crashing', async () => {
    const { encrypt } = await import('../../src/lib/pdf/pdfSecurityService');
    const locked = await encrypt(await createSimplePdf(1), {
      userPassword: 'right',
      ownerPassword: 'owner',
    });
    render(<ToolsWorkspace initialTool="unlock" />);
    await pick(screen.getByTestId('tool-file-input'), pdfFile(locked, 'locked.pdf'));
    fireEvent.change(screen.getByTestId('unlock-password'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByTestId('unlock-run'));
    const alert = await screen.findByRole('alert', {}, { timeout: LONG });
    expect(alert).toHaveTextContent(/password/i);
  }, LONG);

  it('preserves per-file passwords when reordering files in Merge PDFs', async () => {
    render(<ToolsWorkspace initialTool="merge" />);
    const input = screen.getByTestId('tool-file-input');
    const a = pdfFile(await createSimplePdf(1), 'alpha.pdf');
    const b = pdfFile(await createSimplePdf(1), 'beta.pdf');
    fireEvent.change(input, { target: { files: [a, b] } });
    await waitFor(() => expect(screen.getByTestId('merge-order')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Password for alpha.pdf'), {
      target: { value: 'pw-alpha' },
    });
    fireEvent.change(screen.getByLabelText('Password for beta.pdf'), {
      target: { value: 'pw-beta' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Move alpha.pdf later' }));

    expect((screen.getByLabelText('Password for alpha.pdf') as HTMLInputElement).value).toBe('pw-alpha');
    expect((screen.getByLabelText('Password for beta.pdf') as HTMLInputElement).value).toBe('pw-beta');
  });
});