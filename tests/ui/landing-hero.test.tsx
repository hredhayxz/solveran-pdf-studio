import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Hero } from '../../src/components/landing/Hero';
import { Dropzone, formatFileSize } from '../../src/components/landing/Dropzone';
import { FEATURED_TOOLS } from '../../src/lib/tools';

/**
 * Hero + Dropzone contract tests. The drop zone is the landing's single call
 * to action, so its validation, custom-event handshake (`solveran:open-pdf`)
 * and honest "engine lands next milestone" copy are all pinned here.
 *
 * Entrance animations are enhancement only: m.* renders plain elements under
 * jsdom, so every assertion targets DOM semantics — never animation state.
 */

const OPEN_PDF_EVENT = 'solveran:open-pdf';
const NOT_PDF_MESSAGE = 'Not a PDF — please choose a .pdf file';

function makePdf(name = 'test.pdf'): File {
  return new File(['%PDF-1.4'], name, { type: 'application/pdf' });
}

describe('Hero', () => {
  let consoleErrorSpy: MockInstance;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('renders the three trust pills with their exact copy and decorative icons', () => {
    const { container } = render(<Hero />);
    expect(screen.getByText('Zero Uploads')).toBeInTheDocument();
    expect(screen.getByText('100% Offline PWA')).toBeInTheDocument();
    expect(screen.getByText('Unlimited Pages')).toBeInTheDocument();
    const pills = Array.from(container.querySelectorAll('p')).filter((p) =>
      p.classList.contains('rounded-full'),
    );
    expect(pills).toHaveLength(3);
    for (const pill of pills) {
      const icon = pill.querySelector('svg');
      expect(icon).not.toBeNull();
      expect(icon!.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('leads with a single h1 carrying the zero-upload promise and the primary-colored closer', () => {
    const { container } = render(<Hero />);
    const h1s = container.querySelectorAll('h1');
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent('Zero uploads');
    const closer = h1s[0]!.querySelector('span.text-primary');
    expect(closer).not.toBeNull();
    expect(closer!.textContent).toBe('100% yours.');
    expect(container.querySelectorAll('h2')).toHaveLength(0);
  });

  it('links the featured-tool catalog into quick-launch chips pointing at #features', () => {
    render(<Hero />);
    for (const tool of FEATURED_TOOLS) {
      const chip = screen.getByRole('link', { name: `Learn about ${tool.name}` });
      expect(chip).toHaveAttribute('href', '#features');
      expect(chip).toHaveTextContent(tool.name);
      expect(chip.querySelector('svg')).not.toBeNull();
    }
  });

  it('closes with the exact local-processing footnote', () => {
    render(<Hero />);
    expect(
      screen.getByText('Files are processed locally in your browser — nothing is ever uploaded.'),
    ).toBeInTheDocument();
  });

  it('renders the full hero without logging any React errors', () => {
    render(<Hero />);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });
});

describe('Dropzone', () => {
  let consoleErrorSpy: MockInstance;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('exposes the drop area as a keyboard-reachable button named "Open a PDF file"', () => {
    render(<Dropzone />);
    const dropzone = screen.getByRole('button', { name: 'Open a PDF file' });
    expect(dropzone).toHaveAttribute('data-testid', 'dropzone');
    expect(dropzone).toHaveAttribute('tabindex', '0');
    expect(dropzone).toHaveTextContent('Drag & drop your PDF here');
    const input = screen.getByTestId('dropzone-input');
    expect(input).toHaveAttribute('accept', 'application/pdf,.pdf');
    expect(input).toHaveAttribute('aria-hidden', 'true');
    expect(input).toHaveAttribute('tabindex', '-1');
  });

  it('opens the file picker on click', async () => {
    const user = userEvent.setup();
    const clickSpy = vi
      .spyOn(HTMLInputElement.prototype, 'click')
      .mockImplementation(() => undefined);
    render(<Dropzone />);
    await user.click(screen.getByTestId('dropzone'));
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('opens the file picker with Enter and Space on the focused drop area', async () => {
    const user = userEvent.setup();
    const clickSpy = vi
      .spyOn(HTMLInputElement.prototype, 'click')
      .mockImplementation(() => undefined);
    render(<Dropzone />);
    const dropzone = screen.getByTestId('dropzone');
    dropzone.focus();
    expect(dropzone).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(dropzone, { key: ' ' });
    expect(clickSpy).toHaveBeenCalledTimes(2);
  });

  it('accepts a valid .pdf: shows name and size, and dispatches solveran:open-pdf with the file', () => {
    render(<Dropzone />);
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    const file = makePdf();
    fireEvent.change(screen.getByTestId('dropzone-input'), { target: { files: [file] } });

    expect(screen.getByTestId('dropzone-filename')).toHaveTextContent('test.pdf');
    expect(screen.getByText('8 B')).toBeInTheDocument();
    expect(
      screen.getByText('The PDF engine lands in the next milestone — your file stays local.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    const dispatched = dispatchSpy.mock.calls.find(([event]) => event.type === OPEN_PDF_EVENT);
    expect(dispatched).toBeDefined();
    expect((dispatched![0] as CustomEvent<File>).detail).toBe(file);
  });

  it('rejects a non-PDF via role=alert and never dispatches the open event', () => {
    render(<Dropzone />);
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    const notes = new File(['just notes'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByTestId('dropzone-input'), { target: { files: [notes] } });

    expect(screen.getByRole('alert')).toHaveTextContent(NOT_PDF_MESSAGE);
    expect(screen.queryByTestId('dropzone-filename')).not.toBeInTheDocument();
    expect(
      dispatchSpy.mock.calls.filter(([event]) => event.type === OPEN_PDF_EVENT),
    ).toHaveLength(0);
  });

  it('treats a cancelled dialog as a silent no-op (no alert, no event, no filename)', () => {
    render(<Dropzone />);
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    fireEvent.change(screen.getByTestId('dropzone-input'), { target: { files: [] } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByTestId('dropzone-filename')).not.toBeInTheDocument();
    expect(dispatchSpy).not.toHaveBeenCalled();
  });

  it('validates dropped files and flags an empty drop as invalid', () => {
    render(<Dropzone />);
    const dropzone = screen.getByTestId('dropzone');
    const file = makePdf();

    fireEvent.drop(dropzone, { dataTransfer: { files: [file] } });
    expect(screen.getByTestId('dropzone-filename')).toHaveTextContent('test.pdf');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.drop(dropzone, { dataTransfer: { files: [] } });
    expect(screen.getByRole('alert')).toHaveTextContent(NOT_PDF_MESSAGE);
    expect(screen.queryByTestId('dropzone-filename')).not.toBeInTheDocument();
  });

  it('flags data-dragging during dragover and clears it on dragleave', () => {
    render(<Dropzone />);
    const dropzone = screen.getByTestId('dropzone');
    expect(dropzone.getAttribute('data-dragging')).toBe('false');

    fireEvent.dragOver(dropzone);
    expect(dropzone.getAttribute('data-dragging')).toBe('true');

    fireEvent.dragLeave(dropzone);
    expect(dropzone.getAttribute('data-dragging')).toBe('false');
  });

  it('resets to the empty state from the "Choose another file" pill and clears the input', async () => {
    const user = userEvent.setup();
    render(<Dropzone />);
    const input = screen.getByTestId('dropzone-input') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [makePdf()] } });
    expect(screen.getByTestId('dropzone-filename')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /choose another file/i }));

    expect(screen.queryByTestId('dropzone-filename')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Drag & drop your PDF here')).toBeInTheDocument();
    expect(input.value).toBe('');
  });

  it('formats byte sizes across units', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(8)).toBe('8 B');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(1024)).toBe('1.0 KB');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatFileSize(1024 * 1024 * 1024)).toBe('1.0 GB');
  });

  it('renders without logging any React errors', () => {
    render(<Dropzone />);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });
});
