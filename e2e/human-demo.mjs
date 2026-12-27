/**
 * Human-paced live demo against a running site.
 *
 * Opens a VISIBLE Chromium window, moves the real cursor, clicks, types and
 * downloads like a person would, screenshots every step, and records a video
 * so the session can be reviewed afterwards.
 *
 * Usage: node e2e/human-demo.mjs [baseUrl] [fixture]
 *   video + screenshots land in e2e/artifacts/demo/
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { PDFDocument } from 'pdf-lib';

const here = dirname(fileURLToPath(import.meta.url));
const BASE = process.argv[2] ?? 'https://pdf.solveran.com';
const FIXTURE = process.argv[3] ?? 'rich.pdf';
const OUT = join(here, 'artifacts', 'demo');
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const browser = await chromium.launch({ headless: false, slowMo: 120 });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: OUT, size: { width: 1440, height: 900 } },
  acceptDownloads: true,
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

let stepIndex = 0;
async function step(name, action) {
  stepIndex += 1;
  const label = `${String(stepIndex).padStart(2, '0')}-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
  process.stdout.write(`\n▶ ${name} … `);
  try {
    await action();
    await page.screenshot({ path: join(OUT, `${label}.png`) });
    console.log('ok');
  } catch (error) {
    console.log(`FAILED — ${String(error).slice(0, 160)}`);
    await page.screenshot({ path: join(OUT, `${label}-failed.png`) }).catch(() => undefined);
  }
}

const click = async (role, name) => {
  const target = page.getByRole(role, { name, exact: true });
  await target.hover();
  await sleep(150);
  await target.click();
};

const clickToolboxTab = async (name) => {
  const target = page
    .getByRole('navigation', { name: 'Toolbox tools' })
    .getByRole('button', { name, exact: true });
  await target.hover();
  await sleep(150);
  await target.click();
};

/** Move the mouse to a fraction of the canvas and click. */
async function canvasClick(fx, fy, canvasIndex = 0) {
  const canvas = page.locator('[data-testid="page-canvas"]').nth(canvasIndex);
  const box = await canvas.boundingBox();
  const x = box.x + box.width * fx;
  const y = box.y + box.height * fy;
  await page.mouse.move(x, y, { steps: 12 });
  await sleep(120);
  await page.mouse.click(x, y);
  return { x, y, box };
}

async function canvasDrag(fx1, fy1, fx2, fy2, canvasIndex = 0) {
  const canvas = page.locator('[data-testid="page-canvas"]').nth(canvasIndex);
  const box = await canvas.boundingBox();
  const from = { x: box.x + box.width * fx1, y: box.y + box.height * fy1 };
  const to = { x: box.x + box.width * fx2, y: box.y + box.height * fy2 };
  await page.mouse.move(from.x, from.y, { steps: 10 });
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 18 });
  await page.mouse.up();
}

// ---------------------------------------------------------------------

await step('open the live site', async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await sleep(700);
});

await step('scroll the landing page', async () => {
  await page.mouse.move(720, 500);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 600);
    await sleep(220);
  }
  await sleep(500);
});

await step('open a real PDF from the hero', async () => {
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(400);
  await page.setInputFiles('[data-testid="dropzone-input"]', join(here, 'fixtures', FIXTURE));
  await page.waitForSelector('[data-testid="page-canvas"]', { timeout: 30000 });
  await sleep(2200);
});

await step('edit an existing line of text', async () => {
  await click('button', 'Add text');
  await canvasClick(0.25, 0.08);
  await sleep(800);
});

await step('type the replacement wording', async () => {
  const field = page.getByLabel('Annotation text');
  await field.click();
  await page.keyboard.press('Meta+A');
  await page.keyboard.type('Quarterly Report — EDITED', { delay: 40 });
  await sleep(500);
});

await step('move the edited text with the select tool', async () => {
  await click('button', 'Select');
  await canvasDrag(0.25, 0.09, 0.3, 0.14);
  await sleep(400);
});

await step('draw a rectangle', async () => {
  await click('button', 'Rectangle');
  await canvasDrag(0.1, 0.32, 0.38, 0.44);
  await sleep(300);
});

await step('draw freehand ink', async () => {
  await click('button', 'Draw');
  await canvasDrag(0.1, 0.55, 0.35, 0.62);
  await sleep(300);
});

await step('insert a real image with the image tool', async () => {
  await click('button', 'Insert image');
  const chooserPromise = page.waitForEvent('filechooser', { timeout: 15000 });
  await canvasClick(0.62, 0.2);
  const chooser = await chooserPromise;
  await chooser.setFiles(join(here, 'fixtures', 'tiny.png'));
  await sleep(900);
});

await step('fill the PDF form field', async () => {
  const forms = page.getByRole('button', { name: /Form fields/ });
  if ((await forms.count()) > 0) {
    await forms.first().click();
    await sleep(500);
    const input = page.getByLabel('company');
    if (await input.count()) {
      await input.fill('Solveran Ltd');
      await sleep(400);
    }
    await click('button', 'Done');
    await sleep(300);
  }
});

await step('zoom in and out', async () => {
  await click('button', 'Zoom in');
  await click('button', 'Zoom in');
  await sleep(400);
  await click('button', 'Zoom out');
  await sleep(300);
});

await step('rotate and duplicate a page from the rail', async () => {
  await page.getByRole('button', { name: 'Rotate page 1 right' }).click();
  await sleep(600);
  await page.getByRole('button', { name: 'Duplicate page 1' }).click();
  await sleep(600);
});

await step('undo the last two changes', async () => {
  await click('button', 'Undo');
  await sleep(300);
  await click('button', 'Undo');
  await sleep(300);
});

await step('export the edited PDF', async () => {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 40000 }),
    page.getByRole('button', { name: 'Export PDF' }).click(),
  ]);
  const path = join(OUT, 'exported.pdf');
  await download.saveAs(path);
  const doc = await PDFDocument.load(readFileSync(path));
  console.log(`  exported ${download.suggestedFilename()} — ${doc.getPageCount()} pages`);
  await sleep(600);
});

await step('open the toolbox and unlock a locked PDF', async () => {
  // "Close editor" returns to the landing page (where the Toolbox button
  // lives); "Close document" only empties the editor.
  await page.getByRole('button', { name: 'Close editor', exact: true }).click();
  await sleep(600);
  await click('button', 'Toolbox');
  await page.waitForSelector('[data-testid="tools-workspace"]', { timeout: 20000 });
  await page.setInputFiles('[data-testid="tool-file-input"]', join(here, 'fixtures', 'locked.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.fill('[data-testid="unlock-password"]', 'open-sesame');
  await page.click('[data-testid="unlock-run"]');
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 40000 });
  await sleep(600);
});

await step('switch to merge and combine two files', async () => {
  await clickToolboxTab('Merge PDFs');
  await page.setInputFiles('[data-testid="tool-file-input"]', [
    join(here, 'fixtures', 'simple-3.pdf'),
    join(here, 'fixtures', 'simple-1.pdf'),
  ]);
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.click('[data-testid="merge-run"]');
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 40000 });
  await sleep(600);
});

await step('split a document into ranges', async () => {
  await clickToolboxTab('Split PDF');
  await page.setInputFiles('[data-testid="tool-file-input"]', join(here, 'fixtures', 'simple-3.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.fill('[data-testid="split-ranges"]', '1-2, 3');
  await page.click('[data-testid="split-run"]');
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 40000 });
  await sleep(600);
});

await step('compress a document', async () => {
  await clickToolboxTab('Compress PDF');
  await page.setInputFiles('[data-testid="tool-file-input"]', join(here, 'fixtures', 'simple-3.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.click('[data-testid="compress-run"]');
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 40000 });
  await sleep(600);
});

await step('build a PDF from an image', async () => {
  await clickToolboxTab('Images → PDF');
  await page.setInputFiles('[data-testid="tool-file-input"]', join(here, 'fixtures', 'tiny.png'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.click('[data-testid="images-to-pdf-run"]');
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 40000 });
  await sleep(600);
});

await step('watermark a document', async () => {
  await clickToolboxTab('Watermark');
  await page.setInputFiles('[data-testid="tool-file-input"]', join(here, 'fixtures', 'simple-3.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.getByTestId('watermark-text').fill('CONFIDENTIAL');
  await page.click('[data-testid="watermark-run"]');
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 40000 });
  await sleep(600);
});

await step('return to the landing page', async () => {
  await click('button', 'Back to home');
  await sleep(800);
});

console.log(`\nconsole/page errors: ${errors.length ? errors.slice(0, 5).join(' | ') : 'none'}`);
await page.close();
await context.close();
await browser.close();
console.log(`\nvideo + screenshots: ${OUT}`);