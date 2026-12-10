import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, 'artifacts', 'formats');
mkdirSync(OUT, { recursive: true });
const BASE = process.argv[2] ?? 'https://pdf.solveran.com';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const b = await chromium.launch();
const ctx = await b.newContext({ acceptDownloads: true });
const p = await ctx.newPage({ viewport: { width: 1440, height: 900 } });

const describe = (name, path) => {
  const head = readFileSync(path).subarray(0, 5).toString('latin1');
  const kind = head.startsWith('%PDF-') ? 'PDF' : head.startsWith('PK') ? 'ZIP' : head.startsWith('{') ? 'JSON' : 'other';
  console.log(`  ${name.padEnd(28)} → ${kind}  (magic: ${JSON.stringify(head)})`);
};

await p.goto(BASE, { waitUntil: 'networkidle' });
await p.setInputFiles('[data-testid="dropzone-input"]', join(here, 'fixtures', 'rich.pdf'));
await p.waitForSelector('[data-testid="page-canvas"]');
await sleep(2000);
await p.getByRole('button', { name: 'Add text', exact: true }).click();
const box = await p.locator('[data-testid="page-canvas"]').first().boundingBox();
await p.mouse.click(box.x + 150, box.y + 70);
await sleep(600);
await p.getByLabel('Annotation text').fill('FORMAT CHECK');
await sleep(400);
const [editorDl] = await Promise.all([
  p.waitForEvent('download'),
  p.getByRole('button', { name: 'Export PDF' }).click(),
]);
const editorPath = join(OUT, 'editor-export.bin');
await editorDl.saveAs(editorPath);
describe(`editor Export PDF (${editorDl.suggestedFilename()})`, editorPath);

// Toolbox: compress + merge + split + images→PDF + OCR text.
await p.getByRole('button', { name: 'Close editor', exact: true }).click();
await sleep(500);
await p.getByRole('button', { name: 'Toolbox', exact: true }).click();
await p.waitForSelector('[data-testid="tools-workspace"]');

const runTool = async (name, file, runTestId, outName) => {
  await p.getByRole('button', { name, exact: true }).click();
  await p.setInputFiles('[data-testid="tool-file-input"]', file);
  await p.waitForSelector('[data-testid="tool-file-list"]');
  await p.click(`[data-testid="${runTestId}"]`);
  await p.waitForSelector('[data-testid="tool-results"]', { timeout: 60000 });
  const [dl] = await Promise.all([
    p.waitForEvent('download'),
    p.getByRole('button', { name: 'Save' }).click(),
  ]);
  const path = join(OUT, outName);
  await dl.saveAs(path);
  describe(`${name} (${dl.suggestedFilename()})`, path);
};

await runTool('Compress PDF', join(here, 'fixtures', 'simple-3.pdf'), 'compress-run', 'compress.bin');
await runTool('Split PDF', join(here, 'fixtures', 'simple-3.pdf'), 'split-run', 'split.bin');
await runTool('Images → PDF', join(here, 'fixtures', 'tiny.png'), 'images-to-pdf-run', 'images.bin');
await runTool('Watermark', join(here, 'fixtures', 'simple-3.pdf'), 'watermark-run', 'watermark.bin');

await b.close();
