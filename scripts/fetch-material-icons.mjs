/**
 * Developer utility — regenerates `src/components/icons.tsx` from Google's
 * Material Symbols (Rounded) SVGs (Apache-2.0), so the icon set stays
 * accurate instead of being hand-transcribed.
 *
 * Every glyph is stored with its own viewBox because Material Symbols use the
 * 960-unit coordinate space (`0 -960 960 960`) rather than the legacy 24×24
 * grid. The one exception is the GitHub brand mark, which is not part of
 * Material Symbols and is kept as a local 24×24 path.
 *
 * Usage: node scripts/fetch-material-icons.mjs
 * Requires network access; the generated file is committed and offline-safe.
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const target = resolve(here, '../src/components/icons.tsx');

/** App icon name → Material Symbols (Rounded) icon name. */
const GLYPHS = {
  // Feature-card + chrome icons (shared with src/lib/tools.ts).
  edit: 'edit',
  draw: 'draw',
  signature: 'signature',
  redact: 'visibility_off',
  form: 'edit_document',
  image: 'image',
  'lock-open': 'lock_open',
  lock: 'lock',
  merge: 'call_merge',
  compress: 'compress',
  convert: 'sync_alt',
  ocr: 'document_scanner',
  upload: 'upload',
  shield: 'shield',
  bolt: 'bolt',
  'cloud-off': 'cloud_off',
  install: 'install_desktop',
  link: 'link',
  keyboard: 'keyboard',
  check: 'check',
  code: 'code',
  palette: 'palette',

  // Editor tools — one distinct glyph per tool, none shared.
  'tool-select': 'arrow_selector_tool',
  'tool-text': 'title',
  'tool-whiteout': 'ink_eraser',
  'tool-pen': 'stylus',
  'tool-highlighter': 'format_ink_highlighter',
  'tool-rect': 'rectangle',
  'tool-ellipse': 'circle',
  'tool-arrow': 'arrow_outward',
  'tool-line': 'horizontal_rule',
  'tool-redact': 'visibility_off',
  'tool-signature': 'signature',
  'tool-stamp': 'approval',
  'tool-image': 'image',
  'tool-comment': 'chat_bubble',
  'tool-link': 'link',
  'tool-form-text': 'input',
  'tool-form-check': 'check_box',
  'tool-form-radio': 'radio_button_checked',
  'tool-form-select': 'arrow_drop_down',

  // Editor chrome actions.
  undo: 'undo',
  redo: 'redo',
  'zoom-in': 'zoom_in',
  'zoom-out': 'zoom_out',
  'fit-width': 'fit_width',
  'rotate-left': 'rotate_left',
  'rotate-right': 'rotate_right',
  duplicate: 'content_copy',
  trash: 'delete',
  'chevron-up': 'keyboard_arrow_up',
  'chevron-down': 'keyboard_arrow_down',
  'note-add': 'note_add',
  'library-add': 'library_add',
  close: 'close',
  download: 'download',
  pages: 'article',
  properties: 'tune',
  'photo-library': 'photo_library',
  mail: 'mail',
};

/**
 * Brand marks come from Simple Icons (CC0-licensed path data), not Material
 * Symbols — they are trademarks, not UI glyphs, and Material has no equivalent.
 */
const BRAND_GLYPHS = {
  facebook: 'facebook',
  linkedin: 'linkedin',
  x: 'x',
  leetcode: 'leetcode',
  codeforces: 'codeforces',
};

/** GitHub's mark is a brand glyph — not in Material Symbols. */
const GITHUB = {
  viewBox: '0 0 24 24',
  d: 'M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.9-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.1.39-1.99 1.03-2.69-.1-.26-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.58 9.58 0 0 1 5 0c1.91-1.3 2.75-1.02 2.75-1.02.55 1.37.2 2.38.1 2.64.64.7 1.03 1.6 1.03 2.69 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2Z',
};

const resolved = {};
const missing = [];
for (const [appName, materialName] of Object.entries(GLYPHS)) {
  const url = `https://fonts.gstatic.com/s/i/short-term/release/materialsymbolsrounded/${materialName}/default/24px.svg`;
  const res = await fetch(url);
  if (!res.ok) {
    missing.push(`${appName} (${materialName}): HTTP ${res.status}`);
    continue;
  }
  const svg = await res.text();
  const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1];
  const d = [...svg.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]).join(' ');
  if (!viewBox || !d) {
    missing.push(`${appName} (${materialName}): unparseable SVG`);
    continue;
  }
  resolved[appName] = { viewBox, d };
}

for (const [appName, slug] of Object.entries(BRAND_GLYPHS)) {
  const url = `https://cdn.jsdelivr.net/npm/simple-icons@13/icons/${slug}.svg`;
  const res = await fetch(url);
  if (!res.ok) {
    missing.push(`${appName} (${slug}): HTTP ${res.status}`);
    continue;
  }
  const svg = await res.text();
  const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1] ?? '0 0 24 24';
  const d = [...svg.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]).join(' ');
  if (!d) {
    missing.push(`${appName} (${slug}): unparseable SVG`);
    continue;
  }
  resolved[appName] = { viewBox, d };
}

if (missing.length) {
  console.error('Failed to resolve:\n  ' + missing.join('\n  '));
  process.exit(1);
}

const entries = Object.entries(resolved)
  .map(([name, glyph]) => {
    const key = /^[a-z][a-zA-Z0-9]*$/.test(name) ? name : `'${name}'`;
    return `  ${key}: {\n    viewBox: '${glyph.viewBox}',\n    d: ${JSON.stringify(glyph.d)},\n  },`;
  })
  .join('\n');

const file = `import type { JSX as ReactJSX, SVGProps } from 'react';

/**
 * Inline Material Symbols (Rounded) icon set — zero font downloads, zero
 * extra requests, fully offline. Glyph geometry is Google's own SVG path
 * data, re-emitted here as plain strings so every icon renders through one
 * component with no runtime dependency.
 *
 * Every glyph carries its own viewBox: Material Symbols are drawn in a
 * 960-unit space (\`0 -960 960 960\`), not the legacy 24×24 grid. The GitHub
 * mark is the sole local exception because it is a brand glyph.
 *
 * Tool icons are deliberately one-to-one: no two tools share a glyph, and no
 * action borrows a tool's glyph, so the toolbar reads unambiguously.
 *
 * Regenerate with: node scripts/fetch-material-icons.mjs
 */

export interface IconGlyph {
  viewBox: string;
  /** One or more SVG path commands, already concatenated. */
  d: string;
}

export const ICON_GLYPHS = {
${entries}
  github: {
    viewBox: '${GITHUB.viewBox}',
    d: ${JSON.stringify(GITHUB.d)},
  },
} as const satisfies Record<string, IconGlyph>;

export type IconName = keyof typeof ICON_GLYPHS;

interface IconProps extends SVGProps<SVGSVGElement> {
  /** Known icon name; unknown names fall back to the generic code glyph. */
  name: string;
  size?: number;
}

export function Icon({ name, size = 24, ...rest }: IconProps) {
  const glyph = (ICON_GLYPHS as Record<string, IconGlyph>)[name] ?? ICON_GLYPHS.code;
  return (
    <svg
      viewBox={glyph.viewBox}
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d={glyph.d} />
    </svg>
  );
}

export function getIcon(name: string): (props: { size?: number }) => ReactJSX.Element {
  return ({ size = 24 }) => <Icon name={name} size={size} />;
}
`;

writeFileSync(target, file);
console.log(`wrote ${Object.keys(resolved).length + 1} glyphs → ${target}`);
