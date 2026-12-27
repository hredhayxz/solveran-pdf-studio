import type { ComponentType, SVGProps } from 'react';

/**
 * Single source of truth for the Solveran PDF Studio tool catalog.
 * The landing grid, quick-launch chips, and (later) the editor's tool
 * launcher all read from this catalog — one place to add a tool.
 */

export type ToolId =
  | 'edit-text'
  | 'annotate'
  | 'sign-stamp'
  | 'redact'
  | 'forms-links'
  | 'images-watermark'
  | 'unlock'
  | 'protect'
  | 'merge-split'
  | 'compress'
  | 'convert'
  | 'ocr';

export type ToolCategory = 'Editor' | 'Security' | 'Organize' | 'Optimize' | 'Convert & Extract';

export interface Tool {
  id: ToolId;
  name: string;
  description: string;
  category: ToolCategory;
  /** Icon key into the shared icon set (src/components/icons.tsx). */
  icon: string;
  /** Quick-launch chips on the hero highlight these. */
  featured?: boolean;
}

export const TOOLS: Tool[] = [
  {
    id: 'edit-text',
    name: 'Edit Text & Whiteout',
    description:
      'Click any text to rewrite it inline with matching font, size and color — or whiteout and add fresh text anywhere.',
    category: 'Editor',
    icon: 'edit',
    featured: true,
  },
  {
    id: 'annotate',
    name: 'Annotate & Draw',
    description:
      'Freehand pen, highlighter, sticky notes, arrows, lines, rectangles and ellipses with adjustable stroke and opacity.',
    category: 'Editor',
    icon: 'draw',
  },
  {
    id: 'sign-stamp',
    name: 'Sign & Stamp',
    description:
      'Draw, type or upload a signature (saved locally for one-click reuse), plus APPROVED / CONFIDENTIAL / DRAFT stamps and date stamps.',
    category: 'Editor',
    icon: 'signature',
    featured: true,
  },
  {
    id: 'redact',
    name: 'True Redaction',
    description:
      'Permanently black out sensitive areas and strip the underlying text on export — never just a black box drawn on top.',
    category: 'Security',
    icon: 'redact',
    featured: true,
  },
  {
    id: 'forms-links',
    name: 'Forms & Links',
    description:
      'Fill the AcroForm fields a PDF already has — text, checkbox, radio and dropdown — add new text fields and checkboxes, insert clickable links, and flatten everything into the page in one click.',
    category: 'Editor',
    icon: 'form',
  },
  {
    id: 'images-watermark',
    name: 'Images & Watermark',
    description:
      'Place, resize and rotate images on any page; apply diagonal text or image watermarks and “Page X of Y” numbering.',
    category: 'Editor',
    icon: 'image',
  },
  {
    id: 'unlock',
    name: 'Unlock PDF',
    description:
      'Enter the password once, decrypt locally, and download a permanently unlocked copy — the password never leaves your device.',
    category: 'Security',
    icon: 'lock-open',
    featured: true,
  },
  {
    id: 'protect',
    name: 'Protect PDF',
    description:
      'Add an open password plus owner permissions (print, copy, modify) with AES-256 encryption, applied entirely on-device.',
    category: 'Security',
    icon: 'lock',
  },
  {
    id: 'merge-split',
    name: 'Merge & Split',
    description:
      'Combine unlimited PDFs or extract custom ranges (1-3, 5, 8-12), split every N pages, or odd/even into a ZIP.',
    category: 'Organize',
    icon: 'merge',
    featured: true,
  },
  {
    id: 'compress',
    name: 'Compress PDF',
    description:
      'Low / Medium / High presets running in a Web Worker with a live before-vs-after size readout.',
    category: 'Optimize',
    icon: 'compress',
  },
  {
    id: 'convert',
    name: 'PDF ⇄ Images',
    description:
      'Export pages to high-DPI PNG/JPG in a ZIP, or turn JPG/PNG/WebP into a PDF with A4/Letter/Fit layouts and margins.',
    category: 'Convert & Extract',
    icon: 'convert',
  },
  {
    id: 'ocr',
    name: 'Client-Side OCR',
    description:
      'Recognize text inside scanned pages with tesseract.js in a Web Worker — download a searchable PDF with an invisible text layer. Fully offline.',
    category: 'Convert & Extract',
    icon: 'ocr',
  },
];

export const TOOL_CATEGORIES: ToolCategory[] = [
  'Editor',
  'Security',
  'Organize',
  'Optimize',
  'Convert & Extract',
];

export const FEATURED_TOOLS: Tool[] = TOOLS.filter((tool) => tool.featured);

export function getTool(id: ToolId): Tool | undefined {
  return TOOLS.find((tool) => tool.id === id);
}

/** Icon components are registered in a map to keep this module UI-agnostic. */
export type IconComponent = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;
