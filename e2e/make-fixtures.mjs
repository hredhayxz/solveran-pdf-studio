/**
 * Generates the real PDF files the live browser suite feeds into the studio.
 * Everything is written to e2e-live/fixtures/ so runs are reproducible.
 *
 * Run: node e2e-live/make-fixtures.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'fixtures');
mkdirSync(outDir, { recursive: true });

const A4 = [595.28, 841.89];
const LETTER = [792, 612];

async function simple(pageCount, title) {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pageCount; i++) {
    const page = doc.addPage(A4);
    page.drawText(`Page ${i} of ${pageCount}`, {
      x: 60,
      y: 760,
      size: 28,
      font,
      color: rgb(0.04, 0.34, 0.82),
    });
    page.drawText(`LIVE E2E FIXTURE - ${title}`, {
      x: 60,
      y: 700,
      size: 12,
      font,
      color: rgb(0.12, 0.12, 0.12),
    });
    // A solid block so the raster has unambiguous non-white pixels to find.
    page.drawRectangle({ x: 60, y: 500, width: 240, height: 120, color: rgb(0.9, 0.2, 0.2) });
  }
  return doc.save();
}

async function mixedOrientation() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const a = doc.addPage(A4);
  a.drawText('Portrait A4', { x: 60, y: 760, size: 26, font });
  a.drawRectangle({ x: 60, y: 560, width: 200, height: 100, color: rgb(0.2, 0.6, 0.3) });
  const b = doc.addPage(LETTER);
  b.drawText('Landscape Letter', { x: 60, y: 520, size: 26, font });
  b.drawRectangle({ x: 60, y: 320, width: 300, height: 100, color: rgb(0.2, 0.3, 0.8) });
  return doc.save();
}

async function rotated() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const angle of [0, 90, 180, 270]) {
    const page = doc.addPage(A4);
    page.drawText(`Rotated ${angle}`, { x: 60, y: 760, size: 26, font });
    page.drawRectangle({ x: 60, y: 560, width: 200, height: 100, color: rgb(0.5, 0.2, 0.7) });
    page.setRotation(degrees(angle));
  }
  return doc.save();
}

/**
 * AES-256 encryption through the same qpdf WASM build the app ships, so the
 * locked fixture behaves exactly like a real password-protected document.
 */
async function encryptWithQpdf(bytes, userPassword) {
  const init = (await import('@jspawn/qpdf-wasm/qpdf.mjs')).default;
  const wasmBinary = readFileSync('node_modules/@jspawn/qpdf-wasm/qpdf.wasm');
  const stderr = [];
  const module = await init({
    noInitialRun: true,
    print: () => {},
    printErr: (line) => stderr.push(line),
    instantiateWasm: (imports, success) =>
      WebAssembly.instantiate(
        wasmBinary.buffer.slice(wasmBinary.byteOffset, wasmBinary.byteOffset + wasmBinary.byteLength),
        imports,
      ).then((result) => success(result.instance)),
  });
  module.FS.writeFile('/in.pdf', bytes);
  module.callMain([
    '--encrypt', userPassword, 'owner-secret', '256',
    '--print=full', '--extract=y', '--modify=all', '--',
    '/in.pdf', '/out.pdf',
  ]);
  return module.FS.readFile('/out.pdf');
}

const baseFiles = {
  'simple-3.pdf': await simple(3, 'Simple 3'),
  'simple-1.pdf': await simple(1, 'Simple 1'),
  'large-120.pdf': await simple(120, 'Large 120'),
  'mixed-orientation.pdf': await mixedOrientation(),
  'rotated.pdf': await rotated(),
  'fake.pdf': new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]),
  'empty.pdf': new Uint8Array(0),
};

// A 1×1 PNG, for the Images→PDF tool.
const tinyPng = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
);

const files = {
  ...baseFiles,
  'tiny.png': tinyPng,
  'locked.pdf': await encryptWithQpdf(baseFiles['simple-3.pdf'], 'open-sesame'),
};

for (const [name, bytes] of Object.entries(files)) {
  writeFileSync(join(outDir, name), bytes);
  console.log(`${name.padEnd(24)} ${bytes.length} bytes`);
}
