import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

/**
 * Thumbnail rail suites (jsdom, no canvas needed — previews are placeholder
 * cards, so all assertions run against pure store state).
 *
 * The store module is mocked with `importOriginal` so every function stays
 * real EXCEPT `insertPagesFromFile`, whose internals call pdf.js via
 * getDocumentInfo; the file-input flow is asserted by call args instead.
 */
vi.mock('../../src/features/editor/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/features/editor/store')>();
  return { ...actual, insertPagesFromFile: vi.fn().mockResolvedValue(undefined) };
});

import {
  addAnnotation,
  getEditorState,
  insertPagesFromFile,
  loadDocument,
  resetEditorStore,
  undo,
} from '../../src/features/editor/store';
import { ThumbnailRail } from '../../src/features/editor/ThumbnailRail';
import { nextAnnotationId } from '../../src/features/editor/types';
import type { Annotation } from '../../src/features/editor/types';
import { createSimplePdf } from '../utils/pdfFixtures';

function pageIds(): string[] {
  return getEditorState().document?.pages.map((page) => page.id) ?? [];
}

function thumbnails(): HTMLElement[] {
  return screen.getAllByTestId('thumbnail');
}

/** Single thumbnail by document-order index (throws when missing). */
function thumb(index: number): HTMLElement {
  const element = thumbnails()[index];
  if (!element) throw new Error(`No thumbnail at index ${index}`);
  return element;
}

async function loadAndRender(pageCount = 4): Promise<void> {
  await loadDocument(await createSimplePdf(pageCount), 't.pdf');
  render(<ThumbnailRail />);
}

/** jsdom has no DataTransfer constructor — a plain stub is enough. */
function dragTransfer(): DataTransfer {
  return { setData: vi.fn(), effectAllowed: '' } as unknown as DataTransfer;
}

function makeAnnotation(): Annotation {
  return {
    id: nextAnnotationId(),
    kind: 'text',
    x: 10,
    y: 10,
    width: 100,
    height: 30,
    createdAt: 0,
    text: 'note',
  } as Annotation;
}

describe('editor thumbnail rail', () => {
  beforeEach(() => {
    resetEditorStore();
  });

  it('renders one placeholder thumbnail per page, numbered 1..N in document order', async () => {
    await loadAndRender(4);
    expect(screen.getByRole('complementary', { name: 'Page thumbnails' })).toBeInTheDocument();
    const thumbs = thumbnails();
    expect(thumbs).toHaveLength(4);
    thumbs.forEach((thumb, index) => {
      expect(thumb.getAttribute('data-page-id')).toBe(pageIds()[index]);
      expect(within(thumb).getByText(String(index + 1))).toBeInTheDocument();
    });
  });

  it('marks the selected page with aria-current and moves it on click', async () => {
    await loadAndRender(4);
    // loadDocument selects the first page.
    expect(thumb(0)).toHaveAttribute('aria-current', 'true');
    expect(thumb(1)).not.toHaveAttribute('aria-current');

    fireEvent.click(within(thumb(1)).getByRole('button', { name: 'Page 2' }));
    expect(thumb(1)).toHaveAttribute('aria-current', 'true');
    expect(thumb(0)).not.toHaveAttribute('aria-current');
    expect(getEditorState().selectedPageId).toBe(pageIds()[1]);
  });

  it('rotate right flips the aria-current page rotation by 90 degrees', async () => {
    await loadAndRender(4);
    fireEvent.click(within(thumb(2)).getByRole('button', { name: 'Page 3' }));
    expect(thumb(2)).toHaveAttribute('aria-current', 'true');

    fireEvent.click(
      within(thumb(2)).getByRole('button', { name: 'Rotate page 3 right' }),
    );
    expect(getEditorState().document?.pages[2]?.rotation).toBe(90);
    expect(getEditorState().document?.pages[0]?.rotation).toBe(0);
    expect(getEditorState().canUndo).toBe(true);
  });

  it('rotate left applies -90 degrees', async () => {
    await loadAndRender(2);
    fireEvent.click(
      within(thumb(0)).getByRole('button', { name: 'Rotate page 1 left' }),
    );
    // 0 - 90 normalizes to 270.
    expect(getEditorState().document?.pages[0]?.rotation).toBe(270);
  });

  it('duplicate inserts a copy after the page and selects it', async () => {
    await loadAndRender(4);
    fireEvent.click(within(thumb(0)).getByRole('button', { name: 'Duplicate page 1' }));

    const pages = getEditorState().document?.pages ?? [];
    expect(pages).toHaveLength(5);
    expect(getEditorState().selectedPageId).toBe(pages[1]?.id);
    expect(pages[1]?.id).not.toBe(pages[0]?.id);
    // The copy lands directly after its source.
    expect(pageIds()).toEqual([pages[0]?.id, pages[1]?.id, pages[2]?.id, pages[3]?.id, pages[4]?.id]);
  });

  it('delete removes the page and selects its neighbor', async () => {
    await loadAndRender(4);
    const before = pageIds();
    fireEvent.click(within(thumb(1)).getByRole('button', { name: 'Delete page 2' }));

    const pages = getEditorState().document?.pages ?? [];
    expect(pages).toHaveLength(3);
    expect(pageIds()).toEqual([before[0], before[2], before[3]]);
    // Former page 3 (same index as the deleted one) becomes the selection.
    expect(getEditorState().selectedPageId).toBe(before[2]);
    expect(getEditorState().error).toBeNull();
  });

  it('refuses to delete the last page and surfaces the store error', async () => {
    await loadAndRender(1);
    fireEvent.click(within(thumb(0)).getByRole('button', { name: 'Delete page 1' }));

    expect(getEditorState().document?.pages).toHaveLength(1);
    expect(getEditorState().error).toMatch(/last/i);
  });

  it('insert blank page adds a blank page and selects it', async () => {
    await loadAndRender(4);
    fireEvent.click(screen.getByRole('button', { name: 'Insert blank page' }));

    const pages = getEditorState().document?.pages ?? [];
    expect(pages).toHaveLength(5);
    expect(getEditorState().selectedPageId).toBe(pages[1]?.id);
    expect(pages[1]?.source.kind).toBe('blank');
    expect(pages[1]?.annotations).toHaveLength(0);
  });

  it('reorders pages via HTML5 drag and drop (drag 1 onto 3)', async () => {
    await loadAndRender(4);
    const before = pageIds();

    fireEvent.dragStart(thumb(0), { dataTransfer: dragTransfer() });
    fireEvent.dragOver(thumb(2), { dataTransfer: dragTransfer() });
    expect(thumb(2)).toHaveAttribute('data-drag-over', 'true');

    fireEvent.drop(thumb(2), { dataTransfer: dragTransfer() });

    expect(pageIds()).toEqual([before[1], before[2], before[0], before[3]]);
    expect(getEditorState().error).toBeNull();
    // Rendered testid order tracks the new document order, drag marker cleared.
    expect(thumbnails().map((element) => element.getAttribute('data-page-id'))).toEqual(pageIds());
    expect(thumb(2)).not.toHaveAttribute('data-drag-over');
  });

  it('undo restores the page order after a drag reorder', async () => {
    await loadAndRender(4);
    const before = pageIds();

    fireEvent.dragStart(thumb(0), { dataTransfer: dragTransfer() });
    fireEvent.drop(thumb(3), { dataTransfer: dragTransfer() });
    expect(pageIds()).toEqual([before[1], before[2], before[3], before[0]]);

    undo();
    expect(pageIds()).toEqual(before);
    expect(getEditorState().canRedo).toBe(true);
  });

  it('insert pages from another PDF through the hidden file input', async () => {
    await loadDocument(await createSimplePdf(2), 'main.pdf');
    const { container } = render(<ThumbnailRail />);

    const input = container.querySelector('input[type="file"]');
    expect(input).not.toBeNull();
    expect(input!.getAttribute('accept')).toBe('application/pdf,.pdf');

    const file = new File(['%PDF-1.4 fake'], 'other.pdf', { type: 'application/pdf' });
    // restoreMocks clears module-mock implementations between tests.
    vi.mocked(insertPagesFromFile).mockResolvedValue(undefined);
    fireEvent.change(input!, { target: { files: [file] } });

    await waitFor(() => expect(insertPagesFromFile).toHaveBeenCalledTimes(1));
    const [bytesArg, afterArg] = vi.mocked(insertPagesFromFile).mock.calls[0]!;
    const expectedBytes = new TextEncoder().encode('%PDF-1.4 fake');
    expect(bytesArg).toBeInstanceOf(Uint8Array);
    expect(Array.from(bytesArg)).toEqual(Array.from(expectedBytes));
    expect(afterArg).toBe(getEditorState().selectedPageId);
  });

  it('shows an annotation count badge only on annotated pages', async () => {
    await loadDocument(await createSimplePdf(3), 'b.pdf');
    const annotatedPageId = getEditorState().document?.pages[1]?.id;
    addAnnotation(annotatedPageId!, makeAnnotation());
    addAnnotation(annotatedPageId!, makeAnnotation());
    render(<ThumbnailRail />);

    expect(within(thumb(1)).getByTestId('thumbnail-badge')).toHaveTextContent('2');
    expect(within(thumb(0)).queryByTestId('thumbnail-badge')).toBeNull();
    expect(within(thumb(2)).queryByTestId('thumbnail-badge')).toBeNull();
  });

  it('renders a close button when onClose is provided and calls it', async () => {
    await loadDocument(await createSimplePdf(2), 'c.pdf');
    const onClose = vi.fn();
    render(<ThumbnailRail onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Close page panel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('omits the close button when onClose is not provided', async () => {
    await loadDocument(await createSimplePdf(2), 'c.pdf');
    render(<ThumbnailRail />);
    expect(screen.queryByRole('button', { name: 'Close page panel' })).toBeNull();
  });
});
