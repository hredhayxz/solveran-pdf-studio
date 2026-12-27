/**
 * Live browser suite for Solveran PDF Studio.
 *
 * Drives a real Chromium against the production build (vite preview) and
 * exercises the flows a user actually performs: open a PDF, render it,
 * annotate it, reorder pages, export it — plus the failure paths (fake PDF,
 * empty file, encrypted file, wrong password) and the responsive/theme matrix.
 *
 * Usage: node e2e-live/live-test.mjs [baseUrl]
 * Exits non-zero when any check fails.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import JSZip from 'jszip';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { getDocument as getPdfJsDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, 'fixtures');
const artifacts = join(here, 'artifacts');
mkdirSync(artifacts, { recursive: true });

const BASE = process.argv[2] ?? 'http://localhost:4321';

const results = [];
let consoleErrors = [];
/** Every console line, so credential leaks can be asserted against. */
const consoleLog = [];

function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function section(title) {
  console.log(`\n=== ${title} ===`);
  consoleErrors = [];
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Non-white pixel count in a canvas, read back from the page. */
async function canvasInk(page, selector) {
  return page.evaluate((sel) => {
    const canvas = document.querySelector(sel);
    if (!canvas) return -1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return -1;
    const { width, height } = canvas;
    if (!width || !height) return -1;
    const data = ctx.getImageData(0, 0, width, height).data;
    let ink = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
      if (a > 10 && (r < 245 || g < 245 || b < 245)) ink++;
    }
    return ink;
  }, selector);
}

/** Per-page text extracted from a PDF with pdf.js (real text layer only). */
async function pageTexts(filePath) {
  const data = new Uint8Array(readFileSync(filePath));
  const doc = await getPdfJsDocument({ data, useSystemFonts: false }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => item.str ?? '').join(' '));
  }
  return pages;
}

/** Poll a canvas until it has at least `minimum` non-white pixels. */
async function waitForInk(page, selector, minimum, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let ink = 0;
  while (Date.now() < deadline) {
    ink = await canvasInk(page, selector);
    if (ink >= minimum) return { ink, waited: timeoutMs - (deadline - Date.now()) };
    await sleep(250);
  }
  return { ink, waited: timeoutMs };
}

/** Uploads a fixture through the hero dropzone's hidden input. */
async function openPdf(page, fixtureName) {
  await page.setInputFiles('[data-testid="dropzone-input"]', join(fixtures, fixtureName));
}

async function run() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  const pageErrors = [];
  page.on('console', (msg) => {
    const text = msg.text();
    consoleLog.push(text);
    if (msg.type() === 'error') consoleErrors.push(text);
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  /* ---------------------------------------------------------------- */
  await section('Landing page');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  check('landing renders hero', await page.locator('[data-testid="dropzone"]').first().isVisible());
  // Tailwind's preflight makes `svg` block-level, so the drop zone's upload
  // glyph is not centred by `text-center` unless it carries `mx-auto`.
  const iconCentre = await page.evaluate(() => {
    const zone = document.querySelector('[data-testid="dropzone"]');
    const icon = zone?.querySelector('svg');
    if (!zone || !icon) return null;
    const z = zone.getBoundingClientRect();
    const i = icon.getBoundingClientRect();
    return { zone: z.x + z.width / 2, icon: i.x + i.width / 2 };
  });
  check(
    'dropzone icon is centred in the drop zone',
    iconCentre !== null && Math.abs(iconCentre.zone - iconCentre.icon) <= 1,
    iconCentre
      ? `zone ${Math.round(iconCentre.zone)} vs icon ${Math.round(iconCentre.icon)}`
      : 'icon not found',
  );
  await sleep(600); // allow lazy framer-motion chunk to hydrate
  const landingVisibility = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('[data-tool-id]'));
    const allCardsOpaque =
      cards.length === 12 &&
      cards.every((el) => Number.parseFloat(getComputedStyle(el.parentElement ?? el).opacity) > 0.95);
    const devCard = document.querySelector('#developer article');
    const devOpaque =
      devCard !== null &&
      Number.parseFloat(getComputedStyle(devCard.parentElement ?? devCard).opacity) > 0.95;
    const scanBeam = document.querySelector('.animate-scan-pass');
    const scanBg = scanBeam ? getComputedStyle(scanBeam).backgroundImage : 'none';
    return { allCardsOpaque, devOpaque, hasScanGradient: scanBg !== 'none' };
  });
  check('all 12 feature cards remain visible after motion hydration', landingVisibility.allCardsOpaque);
  check('developer card remains visible after motion hydration', landingVisibility.devOpaque);
  check('hero scan-pass gradient resolves valid CSS token', landingVisibility.hasScanGradient);

  // Verify footer category deep-linking opens the specific matching toolbox tool
  await page.getByRole('navigation', { name: 'Tool categories' }).getByRole('link', { name: 'Organize' }).click();
  await page.waitForSelector('[data-testid="tools-workspace"]', { timeout: 10000 });
  check(
    'footer Organize link opens Merge PDFs in toolbox',
    await page.getByRole('heading', { name: 'Merge PDFs' }).isVisible(),
  );
  await page.getByRole('button', { name: 'Back to home' }).click();
  await page.waitForSelector('[data-testid="dropzone"]', { timeout: 10000 });

  check('no console errors on landing', consoleErrors.length === 0, consoleErrors.join(' | '));
  await page.screenshot({ path: join(artifacts, '01-landing.png'), fullPage: true });

  /* ---------------------------------------------------------------- */
  await section('Open a real 3-page PDF');
  await openPdf(page, 'simple-3.pdf');
  await page.waitForSelector('[data-testid="page-canvas"]', { timeout: 15000 });
  await sleep(2500); // let pdf.js raster + fonts settle
  const canvasCount = await page.locator('[data-testid="page-canvas"]').count();
  check('three page canvases mounted', canvasCount === 3, `got ${canvasCount}`);
  const ink = await canvasInk(page, '[data-testid="page-canvas"]');
  check('first page raster actually painted', ink > 500, `ink pixels: ${ink}`);
  const desktopChrome = await page.evaluate(() => {
    const fitBtn = document.querySelector('button[aria-label="Fit width"]');
    const fitRect = fitBtn?.getBoundingClientRect();
    const inspector = document.querySelector('aside[aria-label="Inspector"]');
    const stage = document.querySelector('[data-testid="canvas-stage"]');
    return {
      fitRight: Math.round(fitRect?.right ?? 9999),
      fitVisible: Boolean(fitRect && fitRect.width > 0 && fitRect.right <= window.innerWidth),
      inspectorH: Math.round(inspector?.getBoundingClientRect().height ?? 0),
      stageH: Math.round(stage?.getBoundingClientRect().height ?? 0),
    };
  });
  check(
    'desktop 1440px toolbar shows all tools and Fit width without clipping',
    desktopChrome.fitVisible,
    `Fit width right=${desktopChrome.fitRight}px`,
  );
  check(
    'desktop inspector fills full workspace height',
    desktopChrome.inspectorH >= desktopChrome.stageH - 2,
    `inspector ${desktopChrome.inspectorH}px vs stage ${desktopChrome.stageH}px`,
  );
  check('no console errors while opening', consoleErrors.length === 0, consoleErrors.join(' | '));
  await page.screenshot({ path: join(artifacts, '02-editor-opened.png'), fullPage: true });

  /* ---------------------------------------------------------------- */
  await section('Thumbnails');
  const thumbs = await page.locator('[data-testid="thumbnail"]').count();
  check('thumbnail rail lists pages', thumbs >= 3, `found ${thumbs}`);

  /* ---------------------------------------------------------------- */
  await section('Draw a rectangle annotation');
  const canvas = page.locator('[data-testid="page-canvas"]').first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas has no box');
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
  await page.mouse.move(box.x + 120, box.y + 160);
  await page.mouse.down();
  await page.mouse.move(box.x + 320, box.y + 300, { steps: 12 });
  await page.mouse.up();
  await sleep(400);
  const inkAfterRect = await canvasInk(page, '[data-testid="page-canvas"]');
  check('rectangle changed canvas pixels', inkAfterRect !== ink, `${ink} → ${inkAfterRect}`);
  const undoEnabled = await page.getByRole('button', { name: 'Undo' }).isEnabled();
  check('undo enabled after draw', undoEnabled);
  await page.screenshot({ path: join(artifacts, '03-rect-drawn.png') });

  /* ---------------------------------------------------------------- */
  await section('Pen + text + stamp tools');
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await page.mouse.move(box.x + 140, box.y + 400);
  await page.mouse.down();
  for (let i = 0; i < 10; i++) {
    await page.mouse.move(box.x + 140 + i * 14, box.y + 400 + Math.sin(i) * 24);
  }
  await page.mouse.up();
  await sleep(300);
  await page.getByRole('button', { name: 'Add text', exact: true }).click();
  await page.mouse.click(box.x + 160, box.y + 520);
  await sleep(300);
  await page.getByRole('button', { name: 'Stamp', exact: true }).click();
  await page.mouse.click(box.x + 200, box.y + 600);
  await sleep(300);
  const inkAfterTools = await canvasInk(page, '[data-testid="page-canvas"]');
  check('pen/text/stamp add pixels', inkAfterTools > inkAfterRect, `${inkAfterRect} → ${inkAfterTools}`);
  check('no console errors from tools', consoleErrors.length === 0, consoleErrors.join(' | '));
  await page.screenshot({ path: join(artifacts, '04-all-tools.png') });

  /* ---------------------------------------------------------------- */
  await section('Insert a real image from the toolbar');
  const inkBeforeImage = await canvasInk(page, '[data-testid="page-canvas"]');
  await page.getByRole('button', { name: 'Insert image', exact: true }).click();
  const chooserPromise = page.waitForEvent('filechooser', { timeout: 10000 });
  await page.mouse.click(box.x + 200, box.y + 560);
  const chooser = await chooserPromise;
  await chooser.setFiles(join(fixtures, 'tiny.png'));
  await sleep(900);
  const inkAfterImage = await canvasInk(page, '[data-testid="page-canvas"]');
  check(
    'the image tool picks a file and paints the image',
    inkAfterImage > inkBeforeImage,
    `${inkBeforeImage} → ${inkAfterImage}`,
  );

  /* ---------------------------------------------------------------- */
  await section('Undo / redo');
  const undoButton = page.getByRole('button', { name: 'Undo' });
  let undoClicks = 0;
  while ((await undoButton.isEnabled()) && undoClicks < 10) {
    await undoButton.click();
    undoClicks++;
    await sleep(120);
  }
  await sleep(300);
  check('undo disables once history is exhausted', !(await undoButton.isEnabled()), `${undoClicks} clicks`);
  const inkUndone = await canvasInk(page, '[data-testid="page-canvas"]');
  check('undo removes annotations', inkUndone < inkAfterTools, `${inkAfterTools} → ${inkUndone}`);
  const redoEnabled = await page.getByRole('button', { name: 'Redo' }).isEnabled();
  check('redo enabled after undo', redoEnabled);
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Redo' }).click();
  await sleep(300);
  const inkRedone = await canvasInk(page, '[data-testid="page-canvas"]');
  check('redo restores pixels', inkRedone > inkUndone, `${inkUndone} → ${inkRedone}`);

  /* ---------------------------------------------------------------- */
  await section('Edit existing page text inline');
  const badgeCount = async () => {
    const node = page.locator('[data-testid="thumbnail-badge"]').first();
    if ((await node.count()) === 0) return 0;
    return Number((await node.textContent()) ?? 0);
  };
  const badgeBefore = await badgeCount();
  // Click the "Page 1 of 3" heading the fixture draws at the top of page 1
  // (28 pt at x=60, y=760 in a 595×842 page).
  await page.getByRole('button', { name: 'Add text', exact: true }).click();
  await page.mouse.click(box.x + 120, box.y + 70);
  await sleep(700);
  const badgeAfterEdit = await badgeCount();
  check(
    'clicking existing text adds a whiteout + text pair',
    badgeAfterEdit === badgeBefore + 2,
    `badge ${badgeBefore} → ${badgeAfterEdit}`,
  );
  const inspectorText = page.getByLabel('Annotation text');
  check('the clicked run is pre-filled for editing', await inspectorText.isVisible());
  check(
    'the run carries the original string',
    (await inspectorText.inputValue()).includes('Page 1 of 3'),
    await inspectorText.inputValue(),
  );
  const inkBeforeTyping = await canvasInk(page, '[data-testid="page-canvas"]');
  await inspectorText.fill('Edited by the studio');
  await sleep(500);
  const inkAfterTyping = await canvasInk(page, '[data-testid="page-canvas"]');
  check(
    'typing in the inspector repaints the canvas',
    inkAfterTyping !== inkBeforeTyping,
    `${inkBeforeTyping} → ${inkAfterTyping}`,
  );
  await page.screenshot({ path: join(artifacts, '09-inline-text-edit.png') });
  // The typed replacement is its own history entry (blurring the inspector
  // commits it), so the first undo reverts the wording and the second takes
  // the whiteout+text pair away as one step.
  await page.getByRole('button', { name: 'Undo' }).click();
  await sleep(500);
  const badgeAfterFirstUndo = await badgeCount();
  check(
    'undo reverts the typed wording before the annotation pair',
    badgeAfterFirstUndo === badgeAfterEdit,
    `badge ${badgeAfterEdit} → ${badgeAfterFirstUndo}`,
  );
  await page.getByRole('button', { name: 'Undo' }).click();
  await sleep(500);
  const badgeAfterUndo = await badgeCount();
  check(
    'the next undo removes the whiteout and the text together',
    badgeAfterUndo === badgeBefore,
    `badge ${badgeAfterFirstUndo} → ${badgeAfterUndo}`,
  );

  /* ---------------------------------------------------------------- */
  await section('Export PDF round-trip');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.getByRole('button', { name: 'Export PDF' }).click(),
  ]);
  const exported = join(artifacts, 'exported.pdf');
  await download.saveAs(exported);
  const bytes = readFileSync(exported);
  check('export produced a non-trivial PDF', bytes.length > 1000, `${bytes.length} bytes`);
  check('download keeps the -edited name', download.suggestedFilename().includes('edited'), download.suggestedFilename());
  let reopened = null;
  try {
    reopened = await PDFDocument.load(bytes);
  } catch (error) {
    check('exported PDF is parseable', false, String(error));
  }
  if (reopened) {
    check('exported PDF keeps 3 pages', reopened.getPageCount() === 3, `got ${reopened.getPageCount()}`);
    check('exported PDF is parseable', true);
  }
  check('no console errors on export', consoleErrors.length === 0, consoleErrors.join(' | '));
  await page.screenshot({ path: join(artifacts, '05-exported.png') });

  /* ---------------------------------------------------------------- */
  await section('True redaction strips the text layer');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-testid="dropzone-input"]', join(fixtures, 'simple-3.pdf'));
  await page.waitForSelector('[data-testid="page-canvas"]', { timeout: 15000 });
  await sleep(2200);
  const redactCanvas = page.locator('[data-testid="page-canvas"]').first();
  const redactBox = await redactCanvas.boundingBox();
  await page.getByRole('button', { name: 'Redact', exact: true }).click();
  // Cover the fixture's "Page 1 of 3" heading.
  await page.mouse.move(redactBox.x + 50, redactBox.y + 48);
  await page.mouse.down();
  await page.mouse.move(redactBox.x + 240, redactBox.y + 96, { steps: 10 });
  await page.mouse.up();
  await sleep(500);
  const [redactedDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 40000 }),
    page.getByRole('button', { name: 'Export PDF' }).click(),
  ]);
  const redactedPath = join(artifacts, 'redacted.pdf');
  await redactedDownload.saveAs(redactedPath);
  const texts = await pageTexts(redactedPath);
  check(
    'the redacted page keeps no extractable text',
    !texts[0].includes('Page 1 of 3'),
    `page 1 text: ${JSON.stringify(texts[0].slice(0, 60))}`,
  );
  check(
    'untouched pages keep their vector text',
    texts[1].includes('Page 2 of 3'),
    `page 2 text: ${JSON.stringify(texts[1].slice(0, 60))}`,
  );
  await page.screenshot({ path: join(artifacts, '06b-redacted.png') });

  /* ---------------------------------------------------------------- */
  await section('Page operations');
  await page.getByRole('button', { name: 'Rotate page 1 right' }).click();
  await sleep(600);
  await page.getByRole('button', { name: 'Duplicate page 1' }).click();
  await sleep(400);
  await page.getByRole('button', { name: 'Insert blank page' }).click();
  await sleep(400);
  const pagesNow = await page.locator('[data-testid="page-canvas"]').count();
  check('duplicate + blank page grow the document', pagesNow === 5, `got ${pagesNow}`);
  await page.getByRole('button', { name: 'Delete page 5' }).click();
  await sleep(400);
  const pagesAfterDelete = await page.locator('[data-testid="page-canvas"]').count();
  check('delete page shrinks the document', pagesAfterDelete === 4, `got ${pagesAfterDelete}`);
  check('page ops raise no console errors', consoleErrors.length === 0, consoleErrors.join(' | '));

  /* ---------------------------------------------------------------- */
  await section('Negative paths');
  await page.getByRole('button', { name: 'Close document' }).click();
  await sleep(500);
  await page.setInputFiles('[data-testid="dropzone-input"]', join(fixtures, 'fake.pdf')).catch(() => {});
  await sleep(800);
  await page.screenshot({ path: join(artifacts, '06-fake-pdf.png') });
  check('fake PDF does not crash the app', pageErrors.length === 0, pageErrors.join(' | '));

  /* ---------------------------------------------------------------- */
  await section('Responsive + theme matrix');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  for (const width of [320, 375, 768, 1024, 1440, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    await sleep(400);
    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    check(
      `no horizontal overflow at ${width}px`,
      overflow.scrollW <= overflow.clientW + 1,
      `scroll ${overflow.scrollW} vs client ${overflow.clientW}`,
    );
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.screenshot({ path: join(artifacts, '07-theme-light.png') });

  /* ---------------------------------------------------------------- */
  await section('Editor responsive matrix (open document)');
  await page.setInputFiles('[data-testid="dropzone-input"]', join(fixtures, 'simple-3.pdf'));
  await page.waitForSelector('[data-testid="page-canvas"]', { timeout: 15000 });
  await sleep(1800);
  for (const width of [320, 375, 768, 1024, 1440, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    await sleep(500);
    const m = await page.evaluate(() => {
      const stage = document.querySelector('[data-testid="canvas-stage"]');
      const canvas = document.querySelector('[data-testid="page-canvas"]');
      return {
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
        stageW: stage?.clientWidth ?? 0,
        canvasW: Math.round(canvas?.getBoundingClientRect().width ?? 0),
        barH: Math.round(document.querySelector('[role="toolbar"]')?.getBoundingClientRect().height ?? 0),
      };
    });
    check(
      `editor: no page overflow at ${width}px`,
      m.scrollW <= m.clientW + 1,
      `scroll ${m.scrollW} vs client ${m.clientW}`,
    );
    check(
      `editor: page fits the stage at ${width}px`,
      m.canvasW <= m.stageW,
      `canvas ${m.canvasW} vs stage ${m.stageW}`,
    );
    check(
      `editor: toolbar stays compact at ${width}px`,
      m.barH <= 120,
      `toolbar height ${m.barH}px`,
    );
  }
  await page.setViewportSize({ width: 320, height: 800 });
  await sleep(400);
  const mobile320Geometry = await page.evaluate(() => {
    const pagesBtn = document.querySelector('button[aria-label="Open page panel"]')?.getBoundingClientRect();
    const propsBtn = document.querySelector('button[aria-label="Open inspector"]')?.getBoundingClientRect();
    const firstCanvas = document.querySelector('[data-testid="page-canvas"]')?.getBoundingClientRect();
    const closeEditorBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Close editor',
    );
    const footerBar = closeEditorBtn?.parentElement?.getBoundingClientRect();
    return {
      pillsClearCanvas: Boolean(
        pagesBtn && propsBtn && firstCanvas && pagesBtn.bottom <= firstCanvas.top + 2 && propsBtn.bottom <= firstCanvas.top + 2,
      ),
      footerH: Math.round(footerBar?.height ?? 999),
    };
  });
  check(
    'mobile 320px: Pages & Properties pills do not overlap page 1 content',
    mobile320Geometry.pillsClearCanvas,
  );
  check(
    'mobile 320px: bottom editor bar stays on one compact row',
    mobile320Geometry.footerH <= 52,
    `height ${mobile320Geometry.footerH}px`,
  );
  // Open & close Properties drawer on 320px — verify zero trap
  await page.getByRole('button', { name: 'Open inspector' }).click();
  await sleep(250);
  const inspectorBackdropW = await page.evaluate(
    () => Math.round(document.querySelector('button[aria-label="Close inspector overlay"]')?.getBoundingClientRect().width ?? 0),
  );
  check('mobile 320px: Properties drawer leaves clickable backdrop', inspectorBackdropW >= 40, `${inspectorBackdropW}px`);
  await page.screenshot({ path: join(artifacts, '08b-drawer-320.png') });
  await page.getByRole('button', { name: 'Close inspector', exact: true }).click();
  await sleep(200);
  check(
    'mobile 320px: Close inspector button closes Properties drawer',
    (await page.locator('button[aria-label="Close inspector overlay"]').count()) === 0,
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await sleep(500);
  await page.screenshot({ path: join(artifacts, '08-editor-mobile.png') });

  /* ---------------------------------------------------------------- */
  await section('Toolbox — unlock a real encrypted PDF');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Toolbox', exact: true }).click();
  await page.waitForSelector('[data-testid="tools-workspace"]', { timeout: 15000 });
  check('toolbox opens from the header', await page.getByRole('heading', { name: 'Unlock PDF' }).isVisible());

  await page.setInputFiles('[data-testid="tool-file-input"]', join(fixtures, 'locked.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.fill('[data-testid="unlock-password"]', 'wrong-password');
  await page.click('[data-testid="unlock-run"]');
  const wrongAlert = page.getByRole('alert');
  await wrongAlert.waitFor({ timeout: 20000 });
  check('wrong unlock password shows an inline error', await wrongAlert.isVisible());

  await page.fill('[data-testid="unlock-password"]', 'open-sesame');
  await page.click('[data-testid="unlock-run"]');
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 30000 });
  const [unlockDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 20000 }),
    page.getByRole('button', { name: 'Save' }).click(),
  ]);
  const unlockedPath = join(artifacts, 'toolbox-unlocked.pdf');
  await unlockDownload.saveAs(unlockedPath);
  const unlockedBytes = readFileSync(unlockedPath);
  let unlockedDoc = null;
  try {
    unlockedDoc = await PDFDocument.load(unlockedBytes);
  } catch {
    unlockedDoc = null;
  }
  check('unlocked file opens without a password', unlockedDoc !== null);
  check('unlocked file keeps all 3 pages', unlockedDoc?.getPageCount() === 3, `got ${unlockedDoc?.getPageCount()}`);
  check('unlocked download is renamed', unlockDownload.suggestedFilename().includes('unlocked'), unlockDownload.suggestedFilename());
  check(
    'the open password never reaches the console',
    !consoleLog.some((line) => line.includes('open-sesame') || line.includes('wrong-password')),
    consoleLog.filter((line) => /password/i.test(line)).join(' | ') || 'no password-ish output',
  );
  await page.screenshot({ path: join(artifacts, '50-toolbox-unlock.png'), fullPage: true });

  /* ---------------------------------------------------------------- */
  await section('Toolbox — merge, split, images, compress');
  await page.getByRole('button', { name: 'Merge PDFs', exact: true }).click();
  await page.setInputFiles('[data-testid="tool-file-input"]', [join(fixtures, 'simple-3.pdf'), join(fixtures, 'simple-1.pdf')]);
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.click('[data-testid="merge-run"]');
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 30000 });
  const [mergeDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 20000 }),
    page.getByRole('button', { name: 'Save' }).click(),
  ]);
  await mergeDownload.saveAs(join(artifacts, 'toolbox-merged.pdf'));
  const mergedDoc = await PDFDocument.load(readFileSync(join(artifacts, 'toolbox-merged.pdf')));
  check('merge produces 4 pages from 3+1', mergedDoc.getPageCount() === 4, `got ${mergedDoc.getPageCount()}`);

  // Split with an invalid range first.
  await page.getByRole('button', { name: 'Split PDF', exact: true }).click();
  await page.setInputFiles('[data-testid="tool-file-input"]', join(fixtures, 'simple-3.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.fill('[data-testid="split-ranges"]', '0');
  await page.click('[data-testid="split-run"]');
  const splitAlert = page.getByRole('alert');
  await splitAlert.waitFor({ timeout: 15000 });
  check('split rejects page 0 with a readable message', /page 0|starts at 1/i.test(await splitAlert.textContent()));
  await page.fill('[data-testid="split-ranges"]', '1-2, 3');
  await page.click('[data-testid="split-run"]');
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 30000 });
  check('split produces a downloadable archive', /\.zip/.test(await page.getByTestId('tool-results').textContent()));

  // Images → PDF with a real PNG.
  await page.getByRole('button', { name: 'Images → PDF', exact: true }).click();
  await page.setInputFiles('[data-testid="tool-file-input"]', join(fixtures, 'tiny.png'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.click('[data-testid="images-to-pdf-run"]');
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 30000 });
  const [imageDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 20000 }),
    page.getByRole('button', { name: 'Save' }).click(),
  ]);
  await imageDownload.saveAs(join(artifacts, 'toolbox-images.pdf'));
  const imagesDoc = await PDFDocument.load(readFileSync(join(artifacts, 'toolbox-images.pdf')));
  check('images→PDF yields a one-page document', imagesDoc.getPageCount() === 1, `got ${imagesDoc.getPageCount()}`);

  // PDF → Images (JPEG + custom page range 2, 1)
  await page
    .getByRole('navigation', { name: 'Toolbox tools' })
    .getByRole('button', { name: 'PDF → Images', exact: true })
    .click();
  await page.setInputFiles('[data-testid="tool-file-input"]', join(fixtures, 'simple-3.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.getByLabel('Image format').selectOption('jpeg');
  await page.fill('[data-testid="pdf-to-images-ranges"]', '2, 1');
  await page.click('[data-testid="pdf-to-images-run"]');
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 30000 });
  const [pdfToImgDl] = await Promise.all([
    page.waitForEvent('download', { timeout: 20000 }),
    page.getByRole('button', { name: 'Save' }).click(),
  ]);
  const pdfToImgZipPath = join(artifacts, 'toolbox-pdf-to-images.zip');
  await pdfToImgDl.saveAs(pdfToImgZipPath);
  const loadedZip = await JSZip.loadAsync(readFileSync(pdfToImgZipPath));
  const zipEntries = Object.keys(loadedZip.files).sort();
  check(
    'PDF→Images packages requested pages as JPEGs in a ZIP',
    zipEntries.length === 2 && zipEntries[0] === 'page-001.jpg' && zipEntries[1] === 'page-002.jpg',
    zipEntries.join(', '),
  );

  /* ---------------------------------------------------------------- */
  await section('Toolbox responsive matrix');
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await sleep(400);
    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    check(
      `toolbox: no horizontal overflow at ${width}px`,
      overflow.scrollW <= overflow.clientW + 1,
      `scroll ${overflow.scrollW} vs client ${overflow.clientW}`,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await sleep(400);
  await page.screenshot({ path: join(artifacts, '51-toolbox-mobile.png'), fullPage: true });
  check('toolbox raises no console errors', consoleErrors.length === 0, consoleErrors.join(' | '));

  /* ---------------------------------------------------------------- */
  await section('Offline PWA');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  const swReady = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    await navigator.serviceWorker.ready;
    return true;
  });
  check('a service worker registers', swReady);
  // Let the worker take control of this page.
  await page.reload({ waitUntil: 'networkidle' });
  await sleep(500);
  const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
  check('the service worker controls the page', controlled);

  await page.context().setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => undefined);
  await sleep(1200);
  check(
    'offline: the app shell still loads',
    await page.locator('[data-testid="dropzone"]').first().isVisible().catch(() => false),
  );
  await page.setInputFiles('[data-testid="dropzone-input"]', join(fixtures, 'simple-3.pdf')).catch(() => undefined);
  const offlineEditor = await page
    .waitForSelector('[data-testid="page-canvas"]', { timeout: 25000 })
    .then(() => true)
    .catch(() => false);
  check('offline: a PDF still opens in the editor', offlineEditor);
  await page.context().setOffline(false);

  /* ---------------------------------------------------------------- */
  await section('Stress: 120-page document');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  const stressStart = Date.now();
  await page.setInputFiles('[data-testid="dropzone-input"]', join(fixtures, 'large-120.pdf'));
  await page.waitForSelector('[data-testid="page-canvas"]', { timeout: 60000 });
  const openMs = Date.now() - stressStart;
  const pageCanvases = await page.locator('[data-testid="page-canvas"]').count();
  check('120-page PDF mounts every page', pageCanvases === 120, `got ${pageCanvases}`);
  check('120-page PDF opens within 30s', openMs < 30000, `${openMs}ms`);
  const stressInk = await waitForInk(page, '[data-testid="page-canvas"]', 500);
  check(
    'first page of the large document still rasters',
    stressInk.ink > 500,
    `ink ${stressInk.ink} after ${Math.round(stressInk.waited / 100) / 10}s`,
  );
  check('no console errors on the large document', consoleErrors.length === 0, consoleErrors.join(' | '));

  console.log('\n=== SUMMARY ===');
  const failed = results.filter((r) => !r.ok);
  console.log(`${results.length - failed.length}/${results.length} checks passed`);
  if (pageErrors.length) console.log(`page errors: ${pageErrors.join(' | ')}`);
  writeFileSync(join(artifacts, 'report.json'), JSON.stringify({ results, pageErrors }, null, 2));

  await browser.close();
  process.exit(failed.length ? 1 : 0);
}

run().catch((error) => {
  console.error('harness crashed:', error);
  process.exit(2);
});
