import type { IconName } from '../../components/icons';
import type { ToolCategory, ToolId } from '../../lib/tools';

/**
 * Toolbox catalogue — ids, labels and the mappings from the landing page's
 * tool cards into a specific toolbox tool.
 *
 * Kept apart from `ToolsWorkspace.tsx` on purpose: the landing page needs the
 * ids and labels, but must never pull the panels (and with them pdf-lib and
 * the qpdf WASM loader) into its entry bundle.
 */

export type ToolboxToolId =
  | 'unlock'
  | 'protect'
  | 'merge'
  | 'split'
  | 'extract'
  | 'compress'
  | 'images-to-pdf'
  | 'pdf-to-images'
  | 'watermark'
  | 'page-numbers'
  | 'ocr';

export interface ToolboxEntry {
  id: ToolboxToolId;
  name: string;
  description: string;
  category: ToolboxCategory;
  icon: IconName;
}

export type ToolboxCategory = 'Security' | 'Organize' | 'Optimize' | 'Convert & stamp';

export const TOOLBOX_CATEGORY_ORDER: readonly ToolboxCategory[] = [
  'Security',
  'Organize',
  'Optimize',
  'Convert & stamp',
];

export const TOOLBOX_TOOLS: readonly ToolboxEntry[] = [
  {
    id: 'unlock',
    name: 'Unlock PDF',
    description: 'Remove a password so the file opens freely.',
    category: 'Security',
    icon: 'lock-open',
  },
  {
    id: 'protect',
    name: 'Protect PDF',
    description: 'Add AES-256 encryption and owner permissions.',
    category: 'Security',
    icon: 'lock',
  },
  {
    id: 'merge',
    name: 'Merge PDFs',
    description: 'Combine several documents, in the order you choose.',
    category: 'Organize',
    icon: 'merge',
  },
  {
    id: 'split',
    name: 'Split PDF',
    description: 'Split by ranges, every N pages, or odd/even.',
    category: 'Organize',
    icon: 'duplicate',
  },
  {
    id: 'extract',
    name: 'Extract pages',
    description: 'Keep exactly the pages you list, in your order.',
    category: 'Organize',
    icon: 'library-add',
  },
  {
    id: 'compress',
    name: 'Compress PDF',
    description: 'Shrink a file with a before/after size readout.',
    category: 'Optimize',
    icon: 'compress',
  },
  {
    id: 'images-to-pdf',
    name: 'Images → PDF',
    description: 'Turn PNG, JPG or WebP images into a document.',
    category: 'Convert & stamp',
    icon: 'photo-library',
  },
  {
    id: 'pdf-to-images',
    name: 'PDF → Images',
    description: 'Export pages as high-DPI PNG or JPG images in a ZIP.',
    category: 'Convert & stamp',
    icon: 'convert',
  },
  {
    id: 'watermark',
    name: 'Watermark',
    description: 'Stamp diagonal text across every page.',
    category: 'Convert & stamp',
    icon: 'palette',
  },
  {
    id: 'page-numbers',
    name: 'Page numbers',
    description: 'Add “Page X of Y” in any corner.',
    category: 'Convert & stamp',
    icon: 'pages',
  },
  {
    id: 'ocr',
    name: 'OCR',
    description: 'Read a scan, or make it searchable without changing how it looks.',
    category: 'Convert & stamp',
    icon: 'ocr',
  },
];

/** Landing tool card → the toolbox tool that performs it, when one exists. */
export const TOOLBOX_BY_CATALOG_TOOL: Partial<Record<ToolId, ToolboxToolId>> = {
  unlock: 'unlock',
  protect: 'protect',
  'merge-split': 'merge',
  compress: 'compress',
  convert: 'images-to-pdf',
  'images-watermark': 'watermark',
  ocr: 'ocr',
};

/** Footer category → a representative toolbox tool ('Editor' has none). */
export const TOOLBOX_BY_CATEGORY: Partial<Record<ToolCategory, ToolboxToolId>> = {
  Security: 'unlock',
  Organize: 'merge',
  Optimize: 'compress',
  'Convert & Extract': 'images-to-pdf',
};

export const OPEN_TOOL_EVENT = 'solveran:open-tool';

/** Ask the app shell to switch to the toolbox, optionally on a given tool. */
export function requestToolbox(tool?: ToolboxToolId): void {
  window.dispatchEvent(new CustomEvent(OPEN_TOOL_EVENT, { detail: tool }));
}
