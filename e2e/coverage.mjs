/**
 * Exhaustive live coverage suite.
 *
 * Runs every feature, every option, and the positive / negative / boundary
 * cases around them against a RUNNING DEPLOYMENT (default: production).
 *
 * Usage: node e2e/coverage.mjs [baseUrl]
 * Exit code is non-zero when any check fails.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { PDFDocument } from 'pdf-lib';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, 'fixtures');
const artifacts = join(here, 'artifacts', 'coverage');
mkdirSync(artifacts, { recursive: true });

const BASE = process.argv[2] ?? 'https://pdf.solveran.com';

// The 50 MB fixture is generated on demand (random noise, so it cannot be
// committed); generation takes a few seconds.
if (!existsSync(join(fixtures, 'large-50mb.pdf'))) {
  execFileSync('node', [join(here, 'make-large-fixture.mjs')], { stdio: 'inherit' });
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const results = [];
const consoleErrors = [];
let currentSection = '';

function check(name, ok, detail = '') {
  results.push({ section: currentSection, name, ok: Boolean(ok), detail });
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
function section(title) {
  currentSection = title;
  console.log(`\n=== ${title} ===`);
}

/** Wait until the landing page is interactive again. */
async function reset(page) {
  await page.context().setOffline(false).catch(() => undefined);
  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForSelector('[data-testid="dropzone"]', { timeout: 20000 });
}

async function openPdf(page, fixture) {
  await page.setInputFiles('[data-testid="dropzone-input"]', join(fixtures, fixture));
  await page.waitForSelector('[data-testid="page-canvas"]', { timeout: 30000 });
  await sleep(1600);
}

async function canvasBox(page, index = 0) {
  return page.locator('[data-testid="page-canvas"]').nth(index).boundingBox();
}

async function ink(page, index = 0) {
  return page.evaluate((i) => {
    const canvas = document.querySelectorAll('[data-testid="page-canvas"]')[i];
    if (!canvas) return -1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return -1;
    const { width, height } = canvas;
    if (!width || !height) return -1;
    const data = ctx.getImageData(0, 0, width, height).data;
    let count = 0;
    for (let p = 0; p < data.length; p += 4) {
      if (data[p + 3] > 10 && (data[p] < 245 || data[p + 1] < 245 || data[p + 2] < 245)) count++;
    }
    return count;
  }, index);
}

const badge = async (page, index = 0) => {
  const node = page.locator('[data-testid="thumbnail-badge"]').nth(index);
  if ((await node.count()) === 0) return 0;
  return Number((await node.textContent()) ?? 0);
};

const toolButton = (page, name) => page.getByRole('button', { name, exact: true });

/** Click a tool in the toolbox rail (never the panel's submit button). */
const toolboxTab = (page, name) =>
  page.getByRole('navigation', { name: 'Toolbox tools' }).getByRole('button', { name, exact: true });

/** Draw across the page with the active tool. */
async function drag(page, x1, y1, x2, y2, canvasIndex = 0) {
  const box = await canvasBox(page, canvasIndex);
  const from = { x: box.x + box.width * x1, y: box.y + box.height * y1 };
  const to = { x: box.x + box.width * x2, y: box.y + box.height * y2 };
  await page.mouse.move(from.x, from.y, { steps: 6 });
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
  await sleep(250);
}

async function clickAt(page, x, y, canvasIndex = 0) {
  const box = await canvasBox(page, canvasIndex);
  await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  await sleep(300);
}

/** Run one toolbox tool and return the downloaded file's name + magic. */
async function toolboxRun(page, { tool, files, testId, fill = {}, saveAs }) {
  await page.getByRole('button', { name: tool, exact: true }).click();
  await page.setInputFiles('[data-testid="tool-file-input"]', files);
  await page.waitForSelector('[data-testid="tool-file-list"]', { timeout: 15000 });
  for (const [testIdKey, value] of Object.entries(fill)) {
    await page.fill(`[data-testid="${testIdKey}"]`, value);
  }
  await page.click(`[data-testid="${testId}"]`);
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 90000 });
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.getByRole('button', { name: 'Save' }).click(),
  ]);
  const path = join(artifacts, saveAs);
  await download.saveAs(path);
  const head = readFileSync(path).subarray(0, 5).toString('latin1');
  return { name: download.suggestedFilename(), head, path };
}

const magicOf = (path) => readFileSync(path).subarray(0, 5).toString('latin1');
const isPdf = (path) => magicOf(path).startsWith('%PDF-');

// ---------------------------------------------------------------------

/** Run one section; a failure is recorded and the suite continues. */
async function runSection(title, body) {
  section(title);
  try {
    await body();
  } catch (error) {
    check(`${title}: section completed`, false, String(error).slice(0, 200));
    await page
      .screenshot({ path: join(artifacts, `fail-${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`) })
      .catch(() => undefined);
  }
}

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  acceptDownloads: true,
});
const page = await context.newPage();
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => consoleErrors.push(String(error)));

try {

  /* ---------------------------------------------------------------- */
  
  await runSection('Landing, theme and responsive', async () => {
  await reset(page);
  check('landing renders the hero dropzone', await page.locator('[data-testid="dropzone"]').first().isVisible());
  check('light theme by default', !(await page.evaluate(() => document.documentElement.classList.contains('dark'))));
  const toggle = page.getByRole('button', { name: /theme/i }).first();
  await toggle.click();
  await sleep(300);
  check('theme toggles to dark', await page.evaluate(() => document.documentElement.classList.contains('dark')));
  await page.reload({ waitUntil: 'networkidle' });
  await sleep(400);
  check('theme persists across reload', await page.evaluate(() => document.documentElement.classList.contains('dark')));
  await page.getByRole('button', { name: /theme/i }).first().click();
  await page.getByRole('button', { name: /theme/i }).first().click();
  await sleep(300);

  // Developer section: avatar + every social link.
  await page.locator('#developer').scrollIntoViewIfNeeded();
  await sleep(600);
  const avatarOk = await page.evaluate(() => {
    const img = document.querySelector('#developer img');
    return Boolean(img && img.getAttribute('src')?.includes('developer-avatar') && img.naturalWidth > 0);
  });
  check('developer avatar loads', avatarOk);
  for (const [label, href] of [
    ['GitHub — hredhayxz', 'https://github.com/hredhayxz'],
    ['Facebook — amhredhay', 'https://facebook.com/amhredhay'],
    ['LinkedIn — hredhayxz', 'https://linkedin.com/in/hredhayxz'],
    ['X — hredhayxz', 'https://x.com/hredhayxz'],
    ['LeetCode — hredhayxz', 'https://leetcode.com/u/hredhayxz'],
    ['Codeforces — hredhayxz', 'https://codeforces.com/profile/hredhayxz'],
    ['Email — amhredhay102@gmail.com', 'mailto:amhredhay102@gmail.com'],
  ]) {
    const link = page.getByRole('link', { name: label });
    const ok = (await link.count()) > 0 && (await link.first().getAttribute('href')) === href;
    check(`social link: ${label.split(' — ')[0]}`, ok);
  }
  const solveranLink = await page.evaluate(
    () => document.querySelectorAll('a[href*="solveran.com"]').length,
  );
  check('no dead solveran.com links on the homepage', solveranLink === 0, `${solveranLink} found`);
  const yearOk = await page.evaluate(() => {
    const footer = document.querySelector('footer');
    return Boolean(footer && footer.textContent?.includes(`© ${new Date().getFullYear()} Solveran`));
  });
  check('footer year is computed at render time', yearOk);

  for (const width of [320, 375, 768, 1024, 1440, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    await sleep(350);
    const overflow = await page.evaluate(() => ({
      s: document.documentElement.scrollWidth,
      c: document.documentElement.clientWidth,
    }));
    check(`landing: no horizontal overflow at ${width}px`, overflow.s <= overflow.c + 1, `${overflow.s}/${overflow.c}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  /* ---------------------------------------------------------------- */
  
  });

  await runSection('File boundaries (editor)', async () => {
  await reset(page);
  await page.setInputFiles('[data-testid="dropzone-input"]', join(fixtures, 'empty.pdf'));
  await sleep(1200);
  check('0-byte file is rejected with a message', (await page.getByRole('alert').count()) > 0);
  check('0-byte file leaves the landing usable', await page.locator('[data-testid="dropzone"]').first().isVisible());

  await page.setInputFiles('[data-testid="dropzone-input"]', join(fixtures, 'fake.pdf'));
  await sleep(1200);
  check('renamed non-PDF is rejected', (await page.getByRole('alert').count()) > 0);

  await reset(page);
  await openPdf(page, 'simple-1.pdf');
  check('single-page PDF opens', (await page.locator('[data-testid="page-canvas"]').count()) === 1);

  await reset(page);
  await openPdf(page, 'mixed-orientation.pdf');
  check('mixed A4 + Letter opens', (await page.locator('[data-testid="page-canvas"]').count()) === 2);

  await reset(page);
  await openPdf(page, 'rotated.pdf');
  check('all four rotations open', (await page.locator('[data-testid="page-canvas"]').count()) === 4);

  await reset(page);
  await page.setInputFiles('[data-testid="dropzone-input"]', join(fixtures, 'locked.pdf'));
  await page.waitForSelector('[data-testid="password-dialog"]', { timeout: 20000 });
  check('encrypted PDF asks for a password', (await page.getByTestId('password-dialog').count()) > 0);
  await page.fill('[data-testid="password-input"]', 'wrong');
  await page.click('button:has-text("Unlock")');
  await sleep(1200);
  check('wrong password shows an inline error', (await page.getByRole('alert').count()) > 0);
  await page.fill('[data-testid="password-input"]', 'open-sesame');
  await page.click('button:has-text("Unlock")');
  await page.waitForSelector('[data-testid="page-canvas"]', { timeout: 20000 });
  check('correct password opens the document', (await page.locator('[data-testid="page-canvas"]').count()) === 3);

  await reset(page);
  await page.setInputFiles('[data-testid="dropzone-input"]', join(fixtures, 'locked.pdf'));
  await sleep(1000);
  await page.getByRole('button', { name: /Cancel unlock/ }).click();
  await sleep(600);
  check('cancelling the password dialog returns to the dropzone', await page.locator('[data-testid="dropzone"]').first().isVisible());

  /* ---------------------------------------------------------------- */
  
  });

  await runSection('Every editing tool', async () => {
  await reset(page);
  await openPdf(page, 'rich.pdf');

  // Text: edit existing run.
  await toolButton(page, 'Add text').click();
  await clickAt(page, 0.25, 0.08);
  await sleep(500);
  check('text tool on existing text creates a whiteout + text pair', (await badge(page)) >= 2);
  const inspectorText = page.getByLabel('Annotation text');
  check('the run is pre-filled for editing', (await inspectorText.inputValue()).includes('Quarterly'));
  const inkBeforeTyping = await ink(page);
  await inspectorText.fill('EDITED HEADLINE');
  await sleep(500);
  check('typing repaints the canvas', (await ink(page)) !== inkBeforeTyping);
  await page.screenshot({ path: join(artifacts, 'editor-text.png') });

  // Text: empty space.
  const beforeBlank = await badge(page);
  await clickAt(page, 0.5, 0.75);
  await sleep(400);
  check('text tool on empty space adds a blank box', (await badge(page)) === beforeBlank + 1);

  // Shape + ink tools.
  for (const [tool, from, to] of [
    ['Whiteout', [0.1, 0.3], [0.3, 0.36]],
    ['Draw', [0.1, 0.45], [0.35, 0.5]],
    ['Highlight', [0.1, 0.52], [0.4, 0.56]],
    ['Rectangle', [0.5, 0.3], [0.7, 0.4]],
    ['Ellipse', [0.5, 0.45], [0.68, 0.55]],
    ['Arrow', [0.5, 0.6], [0.72, 0.66]],
    ['Line', [0.5, 0.7], [0.72, 0.75]],
    ['Redact', [0.75, 0.3], [0.92, 0.36]],
  ]) {
    const before = await badge(page);
    await toolButton(page, tool).click();
    await drag(page, from[0], from[1], to[0], to[1]);
    check(`${tool} commits an annotation`, (await badge(page)) === before + 1, `badge ${before}`);
  }

  // Click tools.
  for (const [tool, at, inspectorLabel] of [
    ['Comment', [0.55, 0.62], 'Annotation text'],
    ['Add link', [0.28, 0.66], 'Link URL'],
    ['Text field', [0.3, 0.7], 'Field name'],
    ['Checkbox', [0.55, 0.7], 'Checked'],
    ['Radio group', [0.25, 0.45], 'Field options'],
    ['Dropdown', [0.62, 0.45], 'Field options'],
  ]) {
    const before = await badge(page);
    await toolButton(page, tool).click();
    await clickAt(page, at[0], at[1]);
    check(`${tool} commits an annotation`, (await badge(page)) === before + 1);
    check(`${tool} exposes its inspector control`, (await page.getByLabel(inspectorLabel).count()) > 0);
  }

  // Stamp presets.
  await toolButton(page, 'Stamp').click();
  const beforeStamp = await badge(page);
  await clickAt(page, 0.62, 0.55);
  await sleep(400);
  check('Stamp commits an annotation', (await badge(page)) === beforeStamp + 1);
  const preset = page.getByRole('button', { name: 'CONFIDENTIAL', exact: true });
  await preset.click();
  await sleep(300);
  check('stamp preset applies', (await preset.getAttribute('aria-pressed')) === 'true');

  // Image insert (file picker).
  const inkBeforeImage = await ink(page);
  await toolButton(page, 'Insert image').click();
  const chooserPromise = page.waitForEvent('filechooser', { timeout: 15000 });
  await clickAt(page, 0.78, 0.55);
  const chooser = await chooserPromise;
  await chooser.setFiles(join(fixtures, 'tiny.png'));
  await sleep(900);
  check('image tool places the chosen image', (await ink(page)) > inkBeforeImage);

  // Signature: draw, save, place.
  await toolButton(page, 'Signature').click();
  await page.waitForSelector('[data-testid="signature-dialog"]', { timeout: 10000 });
  const pad = await page.locator('[data-testid="signature-pad"]').boundingBox();
  await page.mouse.move(pad.x + 20, pad.y + 40);
  await page.mouse.down();
  await page.mouse.move(pad.x + 90, pad.y + 20, { steps: 8 });
  await page.mouse.move(pad.x + 160, pad.y + 50, { steps: 8 });
  await page.mouse.up();
  await sleep(300);
  await page.getByTestId('save-signature').click();
  await sleep(800);
  check('saving closes the signature dialog', (await page.getByTestId('signature-dialog').count()) === 0);
  const beforeSig = await badge(page);
  // The tool stays active after the dialog closes, so the next page click
  // places the signature — previously the dialog reopened forever.
  await clickAt(page, 0.4, 0.62);
  await sleep(600);
  check('a saved signature places onto the page', (await badge(page)) >= beforeSig + 1);

  /* ---------------------------------------------------------------- */
  
  });

  await runSection('Selection, history, zoom, page operations', async () => {
  await toolButton(page, 'Select').click();
  await clickAt(page, 0.6, 0.35);
  await sleep(400);
  const selected = await page.locator('[data-testid="annotation-geometry"]').count();
  check('select tool picks an annotation', selected > 0);

  await page.getByRole('button', { name: 'Delete annotation' }).click();
  await sleep(400);
  check('delete removes the selected annotation', (await page.locator('[data-testid="inspector-empty"]').count()) > 0);

  let undoClicks = 0;
  const undo = page.getByRole('button', { name: 'Undo' });
  while ((await undo.isEnabled()) && undoClicks < 40) {
    await undo.click();
    undoClicks += 1;
  }
  check('undo unwinds the whole session', undoClicks > 10, `${undoClicks} clicks`);
  check('undo disables when history is empty', !(await undo.isEnabled()));
  const redo = page.getByRole('button', { name: 'Redo' });
  let redoClicks = 0;
  while ((await redo.isEnabled()) && redoClicks < 10) {
    await redo.click();
    redoClicks += 1;
  }
  check('redo replays operations', redoClicks > 0, `${redoClicks} clicks`);

  const zoomLabel = page.getByTestId('zoom-level');
  for (let i = 0; i < 20; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
  await sleep(400);
  check('zoom clamps at 400%', (await zoomLabel.textContent()) === '400%', await zoomLabel.textContent());
  for (let i = 0; i < 30; i++) await page.getByRole('button', { name: 'Zoom out' }).click();
  await sleep(400);
  check('zoom clamps at 25%', (await zoomLabel.textContent()) === '25%', await zoomLabel.textContent());
  await page.getByRole('button', { name: 'Fit width' }).click();
  await sleep(500);
  check('fit width returns a sane zoom', /%$/.test(await zoomLabel.textContent()));

  const pagesBefore = await page.locator('[data-testid="page-canvas"]').count();
  await page.getByRole('button', { name: 'Rotate page 1 right' }).click();
  await sleep(400);
  await page.getByRole('button', { name: 'Duplicate page 1' }).click();
  await sleep(500);
  check('duplicate adds a page', (await page.locator('[data-testid="page-canvas"]').count()) === pagesBefore + 1);
  await page.getByRole('button', { name: 'Insert blank page' }).click();
  await sleep(500);
  check('insert blank adds a page', (await page.locator('[data-testid="page-canvas"]').count()) === pagesBefore + 2);
  await page.getByRole('button', { name: 'Delete page 3' }).click();
  await sleep(500);
  check('delete page removes one', (await page.locator('[data-testid="page-canvas"]').count()) === pagesBefore + 1);

  const railFileInput = page.locator('label[aria-label="Insert pages from another PDF"] input[type=file]');
  await railFileInput.setInputFiles(join(fixtures, 'simple-1.pdf'));
  await sleep(1500);
  check('insert pages from another PDF works', (await page.locator('[data-testid="page-canvas"]').count()) === pagesBefore + 2);
  check('editor raises no console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

  /* ---------------------------------------------------------------- */
  
  });

  await runSection('Forms: fill, export, flatten', async () => {
  await reset(page);
  await openPdf(page, 'rich.pdf');
  const formsButton = page.getByRole('button', { name: /Form fields/ });
  check('existing AcroForm fields are detected', (await formsButton.count()) > 0);
  await formsButton.first().click();
  await page.waitForSelector('[data-testid="form-fields-dialog"]');
  await page.getByLabel('company').fill('Solveran Ltd');
  await page.getByRole('button', { name: 'Done' }).click();
  await sleep(300);
  const [formDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 40000 }),
    toolButton(page, 'Export PDF').click(),
  ]);
  const formPath = join(artifacts, 'form-filled.pdf');
  await formDownload.saveAs(formPath);
  const filled = await PDFDocument.load(readFileSync(formPath));
  check(
    'exported form keeps the typed value',
    filled.getForm().getTextField('company').getText() === 'Solveran Ltd',
    filled.getForm().getTextField('company').getText(),
  );

  // Flatten on export.
  await formsButton.first().click();
  await page.waitForSelector('[data-testid="form-fields-dialog"]');
  await page.getByLabel('Flatten form on export').check();
  await page.getByRole('button', { name: 'Done' }).click();
  await sleep(300);
  const [flatDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 40000 }),
    toolButton(page, 'Export PDF').click(),
  ]);
  const flatPath = join(artifacts, 'form-flattened.pdf');
  await flatDownload.saveAs(flatPath);
  const flattened = await PDFDocument.load(readFileSync(flatPath));
  check('flattened export has no fields left', flattened.getForm().getFields().length === 0);

  /* ---------------------------------------------------------------- */
  
  });

  await runSection('True redaction strips the text layer', async () => {
  await reset(page);
  await openPdf(page, 'simple-3.pdf');
  await toolButton(page, 'Redact').click();
  await drag(page, 0.08, 0.05, 0.42, 0.12);
  await sleep(400);
  const [redactDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }),
    toolButton(page, 'Export PDF').click(),
  ]);
  const redactPath = join(artifacts, 'redacted.pdf');
  await redactDownload.saveAs(redactPath);
  const redactedPages = await extractText(redactPath);
  check('redacted page keeps no extractable text', !redactedPages[0].includes('Page 1 of 3'), JSON.stringify(redactedPages[0].slice(0, 40)));
  check('untouched pages keep their text', redactedPages[1].includes('Page 2 of 3'));

  /* ---------------------------------------------------------------- */
  
  });

  await runSection('Toolbox: unlock / protect', async () => {
  await reset(page);
  await page.getByRole('button', { name: 'Toolbox', exact: true }).click();
  await page.waitForSelector('[data-testid="tools-workspace"]');
  check('toolbox lists every tool', (await page.getByRole('navigation', { name: 'Toolbox tools' }).getByRole('button').count()) >= 10);

  // Unlock: wrong then right.
  await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(join(fixtures, 'locked.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.fill('[data-testid="unlock-password"]', 'nope');
  await page.click('[data-testid="unlock-run"]');
  await page.getByRole('alert').waitFor({ timeout: 40000 });
  check('unlock rejects a wrong password', (await page.getByRole('alert').count()) > 0);
  await page.fill('[data-testid="unlock-password"]', 'open-sesame');
  await page.click('[data-testid="unlock-run"]');
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 60000 });
  const [unlockResult] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.getByRole('button', { name: 'Save' }).click(),
  ]);
  const unlockedPath = join(artifacts, 'unlocked.pdf');
  await unlockResult.saveAs(unlockedPath);
  check('unlock produces a PDF', isPdf(unlockedPath));
  const unlockedDoc = await PDFDocument.load(readFileSync(unlockedPath));
  check('unlocked PDF keeps 3 pages', unlockedDoc.getPageCount() === 3);
  check('the password never reaches the console', !consoleErrors.some((line) => line.includes('open-sesame')));

  // Protect: disabled without a password, encrypted with one.
  await toolboxTab(page, 'Protect PDF').click();
  await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(join(fixtures, 'simple-3.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  check('protect is disabled until a password is set', await page.getByTestId('protect-run').isDisabled());
  await page.fill('[data-testid="protect-user-password"]', 'letmein');
  await page.getByTestId('protect-run').click();
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 60000 });
  const protectSave = page.getByRole('button', { name: 'Save' }).click();
  const protectDownload = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    protectSave,
  ]).then(([dl]) => dl);
  const protectedPath = join(artifacts, 'protected.pdf');
  await protectDownload.saveAs(protectedPath);
  check('protect produces a PDF', isPdf(protectedPath));
  let lockedLoad = 'loaded';
  try {
    await PDFDocument.load(readFileSync(protectedPath));
  } catch {
    lockedLoad = 'locked';
  }
  check('protected PDF refuses to open without its password', lockedLoad === 'locked');

  /* ---------------------------------------------------------------- */
  
  });

  await runSection('Toolbox: merge / split / extract / compress', async () => {
  await toolboxTab(page, 'Merge PDFs').click();
  await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(join(fixtures, 'simple-3.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  check('merge needs at least two files', await page.getByTestId('merge-run').isDisabled());
  await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(join(fixtures, 'simple-1.pdf'));
  await sleep(400);
  await page.getByTestId('merge-run').click();
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 60000 });
  const mergeDl = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.getByRole('button', { name: 'Save' }).click(),
  ]).then(([dl]) => dl);
  const mergedPath = join(artifacts, 'merged.pdf');
  await mergeDl.saveAs(mergedPath);
  check('merge combines page counts', (await PDFDocument.load(readFileSync(mergedPath))).getPageCount() === 4);

  // Split: every invalid range must produce a readable message.
  await toolboxTab(page, 'Split PDF').click();
  await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(join(fixtures, 'simple-3.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  for (const [ranges, pattern] of [
    ['0', /page 0|starts at 1/i],
    ['-5', /negative/i],
    ['999-1000', /outside|page count/i],
    ['abc', /not a valid page/i],
    ['5-2', /reversed/i],
    ['', /at least one page/i],
  ]) {
    await page.fill('[data-testid="split-ranges"]', ranges);
    await page.getByTestId('split-run').click();
    const alert = page.getByRole('alert');
    const shown = await alert
      .waitFor({ timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    const text = shown ? await alert.first().textContent() : '';
    check(`split rejects "${ranges || '(empty)'}"`, shown && pattern.test(text ?? ''), (text ?? '').slice(0, 60));
    await sleep(200);
  }
  await page.fill('[data-testid="split-ranges"]', '1-2, 3');
  await page.getByTestId('split-run').click();
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 60000 });
  const splitDl = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.getByRole('button', { name: 'Save' }).click(),
  ]).then(([dl]) => dl);
  const splitPath = join(artifacts, 'split.zip');
  await splitDl.saveAs(splitPath);
  check('split produces a ZIP for several ranges', magicOf(splitPath).startsWith('PK'));

  // Extract.
  await toolboxTab(page, 'Extract pages').click();
  await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(join(fixtures, 'simple-3.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.fill('[data-testid="extract-ranges"]', '3, 2');
  await page.getByTestId('extract-run').click();
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 60000 });
  const extractDl = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.getByRole('button', { name: 'Save' }).click(),
  ]).then(([dl]) => dl);
  const extractPath = join(artifacts, 'extracted.pdf');
  await extractDl.saveAs(extractPath);
  check('extract keeps exactly the listed pages', (await PDFDocument.load(readFileSync(extractPath))).getPageCount() === 2);

  // Compress with every preset.
  for (const preset of ['low', 'medium', 'high']) {
    await toolboxTab(page, 'Compress PDF').click();
    await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(join(fixtures, 'simple-3.pdf'));
    await page.waitForSelector('[data-testid="tool-file-list"]');
    await page.getByLabel('Preset').selectOption(preset);
    await page.getByTestId('compress-run').click();
    await page.waitForSelector('[data-testid="tool-results"]', { timeout: 60000 });
    const dl = await Promise.all([
      page.waitForEvent('download', { timeout: 30000 }),
      page.getByRole('button', { name: 'Save' }).click(),
    ]).then(([d]) => d);
    const path = join(artifacts, `compress-${preset}.pdf`);
    await dl.saveAs(path);
    check(`compress (${preset}) produces a PDF`, isPdf(path));
  }

  /* ---------------------------------------------------------------- */
  
  });

  await runSection('Toolbox: images, watermark, page numbers', async () => {
  await toolboxTab(page, 'Images → PDF').click();
  await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(join(fixtures, 'tiny.png'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.getByTestId('images-to-pdf-run').click();
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 60000 });
  const imageDl = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.getByRole('button', { name: 'Save' }).click(),
  ]).then(([dl]) => dl);
  const imagePath = join(artifacts, 'images.pdf');
  await imageDl.saveAs(imagePath);
  check('images→PDF builds a one-page document', (await PDFDocument.load(readFileSync(imagePath))).getPageCount() === 1);

  // Rejecting a non-image.
  await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(join(fixtures, 'fake.pdf'));
  await sleep(400);
  await page.getByTestId('images-to-pdf-run').click();
  const imageAlert = await page.getByRole('alert').waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
  check('images→PDF rejects a non-image file', imageAlert);

  await toolboxTab(page, 'Watermark').click();
  await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(join(fixtures, 'simple-3.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.getByTestId('watermark-text').fill('');
  await page.getByTestId('watermark-run').click();
  const wmAlert = await page.getByRole('alert').waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
  check('watermark requires text or an image', wmAlert);
  await page.getByTestId('watermark-text').fill('CONFIDENTIAL');
  await page.getByTestId('watermark-run').click();
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 60000 });
  const wmDl = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.getByRole('button', { name: 'Save' }).click(),
  ]).then(([dl]) => dl);
  const wmPath = join(artifacts, 'watermarked.pdf');
  await wmDl.saveAs(wmPath);
  check('text watermark produces a PDF', isPdf(wmPath));

  // Image watermark.
  await toolboxTab(page, 'Watermark').click();
  await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(join(fixtures, 'simple-3.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.selectOption('select', 'image');
  await sleep(300);
  const wmImageInput = page.locator('[data-testid="tool-file-input"]').last();
  await wmImageInput.setInputFiles(join(fixtures, 'tiny.png'));
  await sleep(500);
  await page.getByTestId('watermark-run').click();
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 60000 });
  check('image watermark runs', (await page.getByTestId('tool-results').textContent()).includes('Image watermark'));

  await toolboxTab(page, 'Page numbers').click();
  await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(join(fixtures, 'simple-3.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.getByTestId('page-numbers-run').click();
  await page.waitForSelector('[data-testid="tool-results"]', { timeout: 60000 });
  const numberDl = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.getByRole('button', { name: 'Save' }).click(),
  ]).then(([dl]) => dl);
  const numberPath = join(artifacts, 'numbered.pdf');
  await numberDl.saveAs(numberPath);
  const numberedText = (await extractText(numberPath)).join(' ');
  check('page numbers appear in the output', /Page 1 of 3/.test(numberedText), numberedText.slice(0, 60));

  /* ---------------------------------------------------------------- */
  
  });

  await runSection('Toolbox: OCR', async () => {
  await toolboxTab(page, 'OCR').click();
  await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(join(fixtures, 'simple-3.pdf'));
  await page.waitForSelector('[data-testid="tool-file-list"]');
  await page.getByTestId('ocr-run').click();
  const ocrOk = await page
    .waitForSelector('[data-testid="tool-results"]', { timeout: 240000 })
    .then(() => true)
    .catch(() => false);
  check('OCR runs in the browser and returns a result', ocrOk);

  /* ---------------------------------------------------------------- */
  
  });

  await runSection('Large file: 50 MB+', async () => {
    await reset(page);
    const startedAt = Date.now();
    await page.setInputFiles('[data-testid="dropzone-input"]', join(fixtures, 'large-50mb.pdf'));
    const opened = await page
      .waitForSelector('[data-testid="page-canvas"]', { timeout: 150000 })
      .then(() => true)
      .catch(() => false);
    const seconds = Math.round((Date.now() - startedAt) / 100) / 10;
    check('a 50 MB+ PDF opens in the editor', opened, `${seconds}s`);
    check('it opens in under two minutes', seconds < 120, `${seconds}s`);
    const canvases = await page.locator('[data-testid="page-canvas"]').count();
    check('both pages mount', canvases === 2, `got ${canvases}`);
    const pixels = await ink(page);
    check('its page rasterises', pixels > 500, `ink ${pixels}`);
    check('no console errors on the large file', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | '));
  });

  await runSection('Offline PWA', async () => {
  await reset(page);
  const swReady = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    await navigator.serviceWorker.ready;
    return true;
  });
  check('service worker registers', swReady);
  await page.reload({ waitUntil: 'networkidle' });
  await sleep(600);
  check('service worker controls the page', await page.evaluate(() => Boolean(navigator.serviceWorker.controller)));
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => undefined);
  await sleep(1500);
  check('offline: shell still loads', await page.locator('[data-testid="dropzone"]').first().isVisible().catch(() => false));
  await page.setInputFiles('[data-testid="dropzone-input"]', join(fixtures, 'simple-3.pdf')).catch(() => undefined);
  const offlineEditor = await page
    .waitForSelector('[data-testid="page-canvas"]', { timeout: 30000 })
    .then(() => true)
    .catch(() => false);
  check('offline: a PDF still opens', offlineEditor);
  await context.setOffline(false);

  });

} catch (error) {
  check('suite completed without an unhandled error', false, String(error).slice(0, 200));
} finally {
  await page.screenshot({ path: join(artifacts, 'final.png') }).catch(() => undefined);
  await browser.close();
}

console.log('\n=== SUMMARY ===');
const failed = results.filter((entry) => !entry.ok);
console.log(`${results.length - failed.length}/${results.length} checks passed`);
for (const failure of failed) console.log(`  FAILED [${failure.section}] ${failure.name} — ${failure.detail}`);
writeFileSync(join(artifacts, 'report.json'), JSON.stringify({ results, consoleErrors }, null, 2));
process.exit(failed.length ? 1 : 0);

/** Extract per-page text from a local PDF with pdf.js. */
async function extractText(path) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: new Uint8Array(readFileSync(path)) }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => item.str ?? '').join(' '));
  }
  return pages;
}