/**
 * Builds a genuinely large PDF for the size-stress check.
 *
 * Random noise does not compress, so two 2500×2500 RGBA images land the file
 * around 50 MB — enough to exercise upload, parse, and render with a real
 * payload rather than a page-count proxy.
 *
 * Run: node e2e/make-large-fixture.mjs
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'fixtures', 'large-50mb.pdf');
mkdirSync(join(here, 'fixtures'), { recursive: true });

if (existsSync(out) && statSync(out).size > 40 * 1024 * 1024) {
  console.log(`already present (${(statSync(out).size / 1024 / 1024).toFixed(1)} MB)`);
  process.exit(0);
}

const CRC_TABLE = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}
function noisePng(size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  const noise = randomBytes(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    noise.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.Helvetica);
const first = await doc.embedPng(noisePng(2500));
const second = await doc.embedPng(noisePng(2500));

const page = doc.addPage([595.28, 841.89]);
page.drawText('Large file stress fixture', { x: 40, y: 800, size: 18, font, color: rgb(0.05, 0.2, 0.6) });
page.drawImage(first, { x: 0, y: 0, width: 595.28, height: 595.28 });

const page2 = doc.addPage([595.28, 841.89]);
page2.drawText('Second page', { x: 40, y: 800, size: 18, font });
page2.drawImage(second, { x: 0, y: 0, width: 595.28, height: 595.28 });

const bytes = await doc.save();
writeFileSync(out, bytes);
console.log(`wrote ${out} (${(bytes.length / 1024 / 1024).toFixed(1)} MB)`);