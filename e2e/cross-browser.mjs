/**
 * Cross-browser smoke suite.
 *
 * Runs the flows that historically differ between engines — canvas
 * rasterisation, file input, downloads and the qpdf WASM boot — in Chromium,
 * Firefox and WebKit. It is deliberately smaller than the main suite: the
 * goal is "the app works in this engine", not exhaustive coverage.
 *
 * Usage: npm run test:e2e:cross
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
import { PDFDocument } from 'pdf-lib';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, 'fixtures');
const artifacts = join(here, 'artifacts');
const BASE = process.argv[2] ?? 'http://localhost:4321';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const ENGINES = [
  ['chromium', chromium],
  ['firefox', firefox],
  ['webkit', webkit],
];

const results = [];
const record = (engine, name, ok, detail = '') => {
  results.push({ engine, name, ok, detail });
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  [${engine}] ${name}${detail ? ` — ${detail}` : ''}`);
};

async function inkOf(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="page-canvas"]');
    if (!canvas) return -1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return -1;
    const { width, height } = canvas;
    if (!width || !height) return -1;
    const data = ctx.getImageData(0, 0, width, height).data;
    let ink = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 10 && (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245)) ink++;
    }
    return ink;
  });
}

async function waitForInk(page, minimum, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  let ink = 0;
  while (Date.now() < deadline) {
    ink = await inkOf(page);
    if (ink >= minimum) return ink;
    await sleep(300);
  }
  return ink;
}

for (const [engineName, engine] of ENGINES) {
  console.log(`\n=== ${engineName} ===`);
  let browser;
  try {
    browser = await engine.launch();
  } catch (error) {
    record(engineName, 'browser launches', false, String(error).slice(0, 120));
    continue;
  }

  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));

  try {
    await page.goto(BASE, { waitUntil: 'networkidle', timeout: 30000 });
    record(engineName, 'landing renders', await page.locator('[data-testid="dropzone"]').first().isVisible());

    await page.setInputFiles('[data-testid="dropzone-input"]', join(fixtures, 'simple-3.pdf'));
    await page.waitForSelector('[data-testid="page-canvas"]', { timeout: 20000 });
    const canvases = await page.locator('[data-testid="page-canvas"]').count();
    record(engineName, 'editor mounts all pages', canvases === 3, `got ${canvases}`);

    const ink = await waitForInk(page, 500);
    record(engineName, 'canvas rasterises the page', ink > 500, `ink ${ink}`);

    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 30000 }),
      page.getByRole('button', { name: 'Export PDF' }).click(),
    ]);
    const exported = join(artifacts, `cross-${engineName}.pdf`);
    await download.saveAs(exported);
    let pages = -1;
    try {
      pages = (await PDFDocument.load(readFileSync(exported))).getPageCount();
    } catch {
      pages = -1;
    }
    record(engineName, 'export downloads a parseable PDF', pages === 3, `pages ${pages}`);

    // qpdf WASM is the most engine-sensitive code path in the app.
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Toolbox', exact: true }).click();
    await page.waitForSelector('[data-testid="tools-workspace"]', { timeout: 20000 });
    await page.setInputFiles('[data-testid="tool-file-input"]', join(fixtures, 'locked.pdf'));
    await page.waitForSelector('[data-testid="tool-file-list"]');
    await page.fill('[data-testid="unlock-password"]', 'open-sesame');
    await page.click('[data-testid="unlock-run"]');
    const unlocked = await page
      .waitForSelector('[data-testid="tool-results"]', { timeout: 45000 })
      .then(() => true)
      .catch(() => false);
    record(engineName, 'qpdf unlock works', unlocked);

    record(engineName, 'no page errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 160));
  } catch (error) {
    record(engineName, 'suite completed', false, String(error).slice(0, 160));
  } finally {
    await page.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
  }
}

console.log('\n=== SUMMARY ===');
const failed = results.filter((entry) => !entry.ok);
console.log(`${results.length - failed.length}/${results.length} checks passed`);
for (const failure of failed) {
  console.log(`  FAILED [${failure.engine}] ${failure.name} — ${failure.detail}`);
}
process.exit(failed.length ? 1 : 0);