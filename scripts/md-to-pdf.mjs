/**
 * Minimal Markdown → PDF renderer for in-repo documents.
 *
 * It is deliberately tiny: headings, paragraphs, bullets, tables (flattened)
 * and fenced code are laid out in Helvetica/Courier with wrapping and page
 * numbers. It exists so operator docs can ship as a PDF without adding a
 * browser or a headless print step to the toolchain.
 *
 * Usage: node scripts/md-to-pdf.mjs <input.md> <output.pdf> ["Title"]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const [input, output, titleArg] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: node scripts/md-to-pdf.mjs <input.md> <output.pdf> ["Title"]');
  process.exit(1);
}

/** Standard fonts are WinAnsi; fold the typography this repo uses into ASCII. */
const ASCII_FOLD = new Map([
  ['→', '->'], ['←', '<-'], ['⇄', '<->'], ['↔', '<->'], ['⇒', '=>'],
  ['—', '-'], ['–', '-'], ['−', '-'], ['…', '...'], ['•', '-'], ['·', '-'],
  ['≈', '~'], ['≤', '<='], ['≥', '>='], ['×', 'x'], ['✓', 'v'], ['✅', '[x]'],
  ['⏳', '[ ]'], ['⚠', '!'], ['→', '->'], ['“', '"'], ['”', '"'],
  ['‘', "'"], ['’', "'"], [' ', ' '],
  ['│', '|'], ['├', '|'], ['└', '|'], ['┌', '|'], ['┐', '|'], ['┘', '|'],
  ['┴', '|'], ['┬', '|'], ['─', '-'], ['▸', '>'], ['┄', '-'],
]);

function toAscii(text) {
  let out = '';
  for (const char of text) {
    if (char.codePointAt(0) < 128) {
      out += char;
      continue;
    }
    out += ASCII_FOLD.get(char) ?? '?';
  }
  return out;
}

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 54;

const source = toAscii(readFileSync(input, 'utf8')).replace(/\r\n/g, '\n');
const doc = await PDFDocument.create();
doc.setTitle(titleArg ?? input);
doc.setAuthor('Solveran');
doc.setCreator('Solveran PDF Studio');

const regular = await doc.embedFont(StandardFonts.Helvetica);
const bold = await doc.embedFont(StandardFonts.HelveticaBold);
const mono = await doc.embedFont(StandardFonts.Courier);

let page = doc.addPage([PAGE.width, PAGE.height]);
let y = PAGE.height - MARGIN;
let pageNumber = 1;

const stampFooter = () => {
  const label = `${pageNumber}`;
  const width = regular.widthOfTextAtSize(label, 9);
  page.drawText(label, {
    x: PAGE.width / 2 - width / 2,
    y: MARGIN / 2,
    size: 9,
    font: regular,
    color: rgb(0.45, 0.45, 0.45),
  });
};

function newPage() {
  stampFooter();
  page = doc.addPage([PAGE.width, PAGE.height]);
  pageNumber += 1;
  y = PAGE.height - MARGIN;
}

function ensureSpace(height) {
  if (y - height < MARGIN) newPage();
}

function wrap(text, font, size, maxWidth) {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      // A single word longer than the line gets hard-split.
      if (font.widthOfTextAtSize(word, size) > maxWidth) {
        let chunk = '';
        for (const char of word) {
          if (font.widthOfTextAtSize(chunk + char, size) > maxWidth) {
            lines.push(chunk);
            chunk = char;
          } else {
            chunk += char;
          }
        }
        line = chunk;
      } else {
        line = word;
      }
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawLine(text, { font = regular, size = 10, indent = 0, color = rgb(0.1, 0.1, 0.1), leading = 1.45 } = {}) {
  const maxWidth = PAGE.width - MARGIN * 2 - indent;
  for (const line of wrap(text, font, size, maxWidth)) {
    ensureSpace(size * leading);
    page.drawText(line, {
      x: MARGIN + indent,
      y,
      size,
      font,
      color,
    });
    y -= size * leading;
  }
}

let inCode = false;
for (const rawLine of source.split('\n')) {
  const line = rawLine.replace(/\t/g, '    ');

  if (line.trim().startsWith('```')) {
    inCode = !inCode;
    y -= 6;
    continue;
  }

  if (inCode) {
    // Code blocks use Courier at 8.5pt, preserving indentation.
    const text = line.replace(/\s+$/, '');
    if (text.length === 0) {
      y -= 8;
      continue;
    }
    ensureSpace(12);
    page.drawText(text, {
      x: MARGIN + 6,
      y,
      size: 8.5,
      font: mono,
      color: rgb(0.18, 0.2, 0.24),
    });
    y -= 11.5;
    continue;
  }

  if (line.trim().length === 0) {
    y -= 7;
    continue;
  }

  const heading = /^(#{1,4})\s+(.*)$/.exec(line);
  if (heading) {
    const level = heading[1].length;
    const text = heading[2].trim();
    const size = level === 1 ? 20 : level === 2 ? 15 : 12;
    y -= level === 1 ? 10 : 8;
    ensureSpace(size * 2);
    drawLine(text, { font: bold, size, leading: 1.35 });
    y -= 4;
    if (level <= 2) {
      ensureSpace(8);
      page.drawLine({
        start: { x: MARGIN, y },
        end: { x: PAGE.width - MARGIN, y },
        thickness: 0.7,
        color: rgb(0.82, 0.84, 0.88),
      });
      y -= 8;
    }
    continue;
  }

  // Horizontal rule.
  if (/^-{3,}$/.test(line.trim())) {
    y -= 4;
    ensureSpace(8);
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE.width - MARGIN, y },
      thickness: 0.7,
      color: rgb(0.85, 0.86, 0.9),
    });
    y -= 10;
    continue;
  }

  // Table rows: render as aligned text, skipping the separator row.
  if (line.trim().startsWith('|')) {
    if (/^\|[\s:|-]+\|$/.test(line.trim())) continue;
    const cells = line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim().replace(/\*/g, '').replace(/`/g, ''));
    ensureSpace(14);
    drawLine(cells.filter(Boolean).join('   |   '), { size: 8.8, indent: 6, leading: 1.4 });
    continue;
  }

  // Bullets / checkboxes.
  const bullet = /^(\s*)[-*]\s+(.*)$/.exec(line);
  if (bullet) {
    const indent = Math.min(bullet[1].length, 8) * 3;
    const text = bullet[2].replace(/\[ \]/g, '[ ]').replace(/\[x\]/gi, '[x]');
    ensureSpace(14);
    page.drawText('-', {
      x: MARGIN + indent,
      y,
      size: 10,
      font: regular,
      color: rgb(0.35, 0.4, 0.5),
    });
    drawLine(text.replace(/\*/g, '').replace(/`/g, ''), {
      size: 9.8,
      indent: indent + 12,
      leading: 1.45,
    });
    continue;
  }

  // Numbered list items keep their marker.
  const numbered = /^(\s*)(\d+)\.\s+(.*)$/.exec(line);
  if (numbered) {
    const indent = Math.min(numbered[1].length, 8) * 3;
    ensureSpace(14);
    page.drawText(`${numbered[2]}.`, {
      x: MARGIN + indent,
      y,
      size: 9.8,
      font: regular,
      color: rgb(0.35, 0.4, 0.5),
    });
    drawLine(numbered[3], { size: 9.8, indent: indent + 16, leading: 1.45 });
    continue;
  }

  // Blockquote.
  if (line.trim().startsWith('>')) {
    const text = line.trim().replace(/^>\s?/, '');
    ensureSpace(14);
    page.drawRectangle({
      x: MARGIN,
      y: y - 2,
      width: 2,
      height: 11,
      color: rgb(0.12, 0.34, 0.82),
    });
    drawLine(text, { size: 9.6, indent: 12, color: rgb(0.3, 0.34, 0.4), leading: 1.45 });
    continue;
  }

  // Plain paragraph: strip inline emphasis markers, keep the words.
  drawLine(line.replace(/\*/g, '').replace(/`/g, ''), { size: 9.8, leading: 1.5 });
}

stampFooter();

const bytes = await doc.save();
writeFileSync(output, bytes);
console.log(`wrote ${output} (${doc.getPageCount()} pages, ${bytes.length} bytes)`);