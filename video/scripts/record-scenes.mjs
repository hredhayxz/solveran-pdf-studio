/**
 * Records 7 curated, modular 1920x1080 real browser clips of Solveran PDF Studio
 * against a local production preview server, complete with a smooth injected vector
 * cursor + animated click ripples, then transcodes every clip to constant 30 FPS
 * 1920x1080 H.264 (yuv420p) MP4 inside video/public/clips/.
 */
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const videoRoot = dirname(here);
const repoRoot = dirname(videoRoot);
const fixturesDir = join(videoRoot, 'fixtures');
const rawDir = join(videoRoot, 'raw-recordings');
const clipsDir = join(videoRoot, 'public', 'clips');
const clipFramesDir = join(videoRoot, 'out', 'clip-previews');

mkdirSync(rawDir, { recursive: true });
mkdirSync(clipsDir, { recursive: true });
mkdirSync(clipFramesDir, { recursive: true });

const PORT = 4325;
const BASE = `http://localhost:${PORT}`;
const ONLY_CLIPS = new Set(process.argv.slice(2));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Injected DOM cursor + click ripple so Playwright video captures crystal-clear
 * human-like pointer choreography at 1920x1080.
 */
const CURSOR_INIT_SCRIPT = () => {
  const mount = () => {
    if (document.getElementById('__slv_cursor_root')) return;
    const style = document.createElement('style');
    style.textContent = `
      #__slv_cursor_root {
        position: fixed;
        top: 0;
        left: 0;
        width: 34px;
        height: 34px;
        pointer-events: none;
        z-index: 2147483647;
        transform: translate3d(-100px, -100px, 0);
        transition: transform 28ms linear;
        filter: drop-shadow(0 4px 10px rgba(4, 30, 73, 0.38));
      }
      .__slv_ripple {
        position: fixed;
        width: 44px;
        height: 44px;
        margin-left: -22px;
        margin-top: -22px;
        border-radius: 9999px;
        border: 3px solid #0b57d0;
        background: rgba(76, 141, 255, 0.22);
        pointer-events: none;
        z-index: 2147483646;
        animation: __slv_ripple_anim 460ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
      }
      @keyframes __slv_ripple_anim {
        0% { transform: scale(0.28); opacity: 0.95; }
        100% { transform: scale(1.65); opacity: 0; }
      }
    `;
    document.head.appendChild(style);

    const cursor = document.createElement('div');
    cursor.id = '__slv_cursor_root';
    cursor.innerHTML = `
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M5.5 3.2L25.8 14.9C26.9 15.5 26.6 17.2 25.3 17.5L16.4 19.3L12.3 27.5C11.7 28.7 10.0 28.4 9.7 27.1L4.1 4.7C3.8 3.5 4.5 2.6 5.5 3.2Z"
              fill="#0B57D0" stroke="#FFFFFF" stroke-width="2.4" stroke-linejoin="round"/>
      </svg>
    `;
    document.body.appendChild(cursor);

    window.addEventListener(
      'mousemove',
      (e) => {
        cursor.style.transform = `translate3d(${e.clientX - 4}px, ${e.clientY - 3}px, 0)`;
      },
      { passive: true, capture: true },
    );
    window.addEventListener(
      'mousedown',
      (e) => {
        const r = document.createElement('div');
        r.className = '__slv_ripple';
        r.style.left = `${e.clientX}px`;
        r.style.top = `${e.clientY}px`;
        document.body.appendChild(r);
        setTimeout(() => r.remove(), 500);
      },
      { passive: true, capture: true },
    );
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  } else {
    mount();
  }
};

async function startPreviewServer() {
  const child = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(BASE);
      if (res.ok) return child;
    } catch {
      // wait
    }
    await sleep(250);
  }
  child.kill('SIGTERM');
  throw new Error(`Vite preview server did not start on ${BASE}`);
}

/** Smoothly move mouse with ease-in-out interpolation to a locator and click it. */
async function smoothMove(page, state, toX, toY, steps = 20) {
  const fromX = state.x;
  const fromY = state.y;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    const x = fromX + (toX - fromX) * ease;
    const y = fromY + (toY - fromY) * ease;
    await page.mouse.move(x, y);
    await sleep(14);
  }
  state.x = toX;
  state.y = toY;
}

async function moveToLocator(page, state, locator, steps = 20) {
  await locator.scrollIntoViewIfNeeded().catch(() => undefined);
  const box = await locator.boundingBox();
  if (!box) throw new Error('Target locator has no boundingBox');
  const tx = box.x + box.width * 0.5;
  const ty = box.y + box.height * 0.5;
  await smoothMove(page, state, tx, ty, steps);
  return box;
}

async function humanClick(page, state, locator, steps = 18) {
  const box = await moveToLocator(page, state, locator, steps);
  await sleep(90);
  await page.mouse.click(state.x, state.y);
  await sleep(160);
  return box;
}

async function canvasPoint(page, fx, fy, index = 0) {
  const canvas = page.locator('[data-testid="page-canvas"]').nth(index);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('page-canvas boundingBox missing');
  return {
    x: box.x + box.width * fx,
    y: box.y + box.height * fy,
    box,
  };
}

async function humanCanvasClick(page, state, fx, fy, steps = 18) {
  const pt = await canvasPoint(page, fx, fy);
  await smoothMove(page, state, pt.x, pt.y, steps);
  await sleep(100);
  await page.mouse.click(pt.x, pt.y);
  await sleep(180);
  return pt;
}

async function humanCanvasDrag(page, state, fx1, fy1, fx2, fy2, steps = 22) {
  const p1 = await canvasPoint(page, fx1, fy1);
  const p2 = await canvasPoint(page, fx2, fy2);
  await smoothMove(page, state, p1.x, p1.y, 16);
  await sleep(90);
  await page.mouse.down();
  await sleep(50);
  await smoothMove(page, state, p2.x, p2.y, steps);
  await sleep(80);
  await page.mouse.up();
  await sleep(200);
}

/**
 * Records a single modular scene in an isolated 1920x1080 context, closes it cleanly,
 * transcodes to 30 FPS 1920x1080 H.264 MP4, and saves a mid-clip QA PNG preview.
 */
async function recordClip(browser, clipName, fn, { darkMode = false } = {}) {
  if (ONLY_CLIPS.size > 0 && !ONLY_CLIPS.has(clipName)) {
    console.log(`⏭ Skipping [${clipName}] (already recorded)`);
    return;
  }
  console.log(`\n▶ Recording [${clipName}] at 1920x1080...`);
  const tmpVidDir = join(rawDir, clipName);
  rmSync(tmpVidDir, { recursive: true, force: true });
  mkdirSync(tmpVidDir, { recursive: true });

  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    recordVideo: { dir: tmpVidDir, size: { width: 1920, height: 1080 } },
    acceptDownloads: true,
    colorScheme: darkMode ? 'dark' : 'light',
  });
  await context.addInitScript(CURSOR_INIT_SCRIPT);
  if (darkMode) {
    await context.addInitScript(() => {
      try {
        localStorage.setItem('solveran-theme', 'dark');
      } catch {}
    });
  } else {
    await context.addInitScript(() => {
      try {
        localStorage.setItem('solveran-theme', 'light');
      } catch {}
    });
  }

  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  const mouseState = { x: 960, y: 540 };
  await fn(page, mouseState);

  const videoObj = page.video();
  await page.close();
  await context.close();

  const recordedWebm = videoObj ? await videoObj.path() : null;
  const fallbackWebm = readdirSync(tmpVidDir)
    .filter((f) => f.endsWith('.webm'))
    .map((f) => join(tmpVidDir, f))[0];
  const srcWebm = recordedWebm && existsSync(recordedWebm) ? recordedWebm : fallbackWebm;
  if (!srcWebm || !existsSync(srcWebm)) {
    throw new Error(`No WebM produced for ${clipName}`);
  }

  const namedWebm = join(rawDir, `${clipName}.webm`);
  renameSync(srcWebm, namedWebm);

  const outMp4 = join(clipsDir, `${clipName}.mp4`);
  // Trim first 0.25s white blank browser-boot flash & transcode to CFR 30 FPS 1920x1080 H.264 yuv420p
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-v',
      'error',
      '-ss',
      '0.25',
      '-i',
      namedWebm,
      '-vf',
      'fps=30,scale=1920:1080:flags=lanczos',
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '15',
      '-pix_fmt',
      'yuv420p',
      '-an',
      outMp4,
    ],
    { stdio: 'inherit' },
  );

  // Extract a representative mid-clip frame for visual QA
  const durStr = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      outMp4,
    ],
    { encoding: 'utf8' },
  ).trim();
  const dur = Number.parseFloat(durStr);
  const mid = Math.max(0.5, dur * 0.65).toFixed(2);
  execFileSync(
    'ffmpeg',
    ['-y', '-v', 'error', '-ss', mid, '-i', outMp4, '-frames:v', '1', join(clipFramesDir, `${clipName}.png`)],
    { stdio: 'inherit' },
  );

  console.log(
    `  ✓ ${clipName}.mp4 (${dur.toFixed(2)}s, ${(statSync(outMp4).size / 1024 / 1024).toFixed(2)} MB)${
      pageErrors.length ? ` [WARN errors: ${pageErrors.join('; ')}]` : ''
    }`,
  );
}

const server = await startPreviewServer();
const browser = await chromium.launch({ headless: true });

try {
  // =========================================================================
  // CLIP 01: Landing Page Hero & Drag-and-Drop PDF Opening
  // =========================================================================
  await recordClip(browser, 'clip-01-landing-open', async (page, m) => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.mouse.move(m.x, m.y);
    await sleep(600);

    // Glide across HeroVisual & Dropzone
    const dropzone = page.locator('[data-testid="dropzone"]').first();
    await moveToLocator(page, m, page.getByText('Zero Uploads').first(), 20);
    await sleep(350);
    await moveToLocator(page, m, dropzone, 24);
    await sleep(450);

    // Visual active drop highlight before opening PDF
    await page.mouse.click(m.x, m.y);
    await page.setInputFiles('[data-testid="dropzone-input"]', join(fixturesDir, 'demo-proposal.pdf'));
    await page.waitForSelector('[data-testid="page-canvas"]', { timeout: 20000 });
    await sleep(1800);

    // Glide onto rendered document page 1
    await humanCanvasClick(page, m, 0.45, 0.25, 20);
    await sleep(800);
  });

  // =========================================================================
  // CLIP 02: Inline PDF Text Editing, Highlighting, Shapes & Arrow Annotations
  // =========================================================================
  await recordClip(browser, 'clip-02-inline-edit', async (page, m) => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.setInputFiles('[data-testid="dropzone-input"]', join(fixturesDir, 'demo-proposal.pdf'));
    await page.waitForSelector('[data-testid="page-canvas"]', { timeout: 20000 });
    await sleep(1600);

    // 1. Select 'Add text' and click existing PDF title ("Quarterly Strategy Report")
    await humanClick(page, m, page.getByRole('button', { name: 'Add text', exact: true }));
    await humanCanvasClick(page, m, 0.26, 0.086, 20);
    await sleep(450);

    // 2. Edit text live in Inspector
    const textInput = page.getByLabel('Annotation text');
    await humanClick(page, m, textInput, 22);
    await textInput.fill('');
    await page.keyboard.type('Quarterly Strategy — APPROVED 2026', { delay: 28 });
    await sleep(450);

    // 3. Highlight key executive summary line
    await humanClick(page, m, page.getByRole('button', { name: 'Highlight', exact: true }), 20);
    await humanCanvasDrag(page, m, 0.095, 0.198, 0.84, 0.206, 24);
    await sleep(350);

    // 4. Draw Rectangle around Q1-Q4 chart & set Blue color
    await humanClick(page, m, page.getByRole('button', { name: 'Rectangle', exact: true }), 18);
    await humanCanvasDrag(page, m, 0.11, 0.39, 0.63, 0.555, 22);
    const blueSwatch = page.getByRole('button', { name: 'Color: Blue' });
    if (await blueSwatch.count()) {
      await humanClick(page, m, blueSwatch, 18);
    }
    await sleep(300);

    // 5. Draw directional Arrow pointing to $148,500 Net Savings KPI
    await humanClick(page, m, page.getByRole('button', { name: 'Arrow', exact: true }), 20);
    await humanCanvasDrag(page, m, 0.78, 0.43, 0.36, 0.31, 20);
    const redSwatch = page.getByRole('button', { name: 'Color: Red' });
    if (await redSwatch.count()) {
      await humanClick(page, m, redSwatch, 16);
    }
    await sleep(900);
  });

  // =========================================================================
  // CLIP 03: Digital Signature Creation, Vault Save, Placement & APPROVED Stamp
  // =========================================================================
  await recordClip(browser, 'clip-03-signature-stamp', async (page, m) => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.setInputFiles('[data-testid="dropzone-input"]', join(fixturesDir, 'demo-proposal.pdf'));
    await page.waitForSelector('[data-testid="page-canvas"]', { timeout: 20000 });
    await sleep(1500);

    // Scroll stage slightly so bottom Signature & Stamp boxes are prominently visible
    await page.evaluate(() => {
      const stage = document.querySelector('[data-testid="canvas-stage"]');
      if (stage) stage.scrollTo({ top: 240, behavior: 'instant' });
    });
    await sleep(350);

    // 1. Open Signature dialog & draw realistic cursive signature
    await humanClick(page, m, page.getByRole('button', { name: 'Signature', exact: true }), 20);
    await page.waitForSelector('[data-testid="signature-dialog"]', { timeout: 10000 });
    await sleep(350);

    const pad = page.locator('[data-testid="signature-pad"]');
    const padBox = await pad.boundingBox();
    if (!padBox) throw new Error('signature-pad boundingBox missing');

    // Smooth calligraphic stroke
    const pts = [
      [0.14, 0.68],
      [0.20, 0.25],
      [0.27, 0.70],
      [0.34, 0.42],
      [0.42, 0.62],
      [0.50, 0.32],
      [0.58, 0.64],
      [0.68, 0.45],
      [0.78, 0.56],
      [0.86, 0.40],
    ];
    await smoothMove(page, m, padBox.x + padBox.width * pts[0][0], padBox.y + padBox.height * pts[0][1], 16);
    await page.mouse.down();
    for (let i = 1; i < pts.length; i++) {
      await smoothMove(page, m, padBox.x + padBox.width * pts[i][0], padBox.y + padBox.height * pts[i][1], 6);
    }
    await page.mouse.up();
    await sleep(220);

    // Underline flourish
    await smoothMove(page, m, padBox.x + padBox.width * 0.18, padBox.y + padBox.height * 0.78, 8);
    await page.mouse.down();
    await smoothMove(page, m, padBox.x + padBox.width * 0.82, padBox.y + padBox.height * 0.72, 12);
    await page.mouse.up();
    await sleep(350);

    // Save signature
    await humanClick(page, m, page.getByTestId('save-signature'), 16);
    await sleep(500);

    // Place saved signature inside AUTHORIZED SIGNATURE box (left bottom box)
    await humanCanvasClick(page, m, 0.27, 0.85, 20);
    await sleep(600);

    // 2. Select Stamp tool and place APPROVED stamp inside OFFICIAL VERIFICATION STAMP box (right bottom box)
    await humanClick(page, m, page.getByRole('button', { name: 'Stamp', exact: true }), 20);
    await humanCanvasClick(page, m, 0.68, 0.85, 20);
    await sleep(350);

    // Ensure APPROVED preset & Green color swatch are clicked
    const approvedBtn = page.getByRole('button', { name: 'APPROVED', exact: true });
    if (await approvedBtn.count()) {
      await humanClick(page, m, approvedBtn, 16);
    }
    const greenSwatch = page.getByRole('button', { name: 'Color: Green' });
    if (await greenSwatch.count()) {
      await humanClick(page, m, greenSwatch, 14);
    }
    await sleep(1000);
  });

  // =========================================================================
  // CLIP 04: True PDF Redaction & Interactive AcroForm Filling
  // =========================================================================
  await recordClip(browser, 'clip-04-redact-forms', async (page, m) => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.setInputFiles('[data-testid="dropzone-input"]', join(fixturesDir, 'demo-proposal.pdf'));
    await page.waitForSelector('[data-testid="page-canvas"]', { timeout: 20000 });
    await sleep(1500);

    await page.evaluate(() => {
      const stage = document.querySelector('[data-testid="canvas-stage"]');
      if (stage) stage.scrollTo({ top: 180, behavior: 'instant' });
    });
    await sleep(350);

    // 1. Select Redact tool and drag across confidential account & escrow key row
    await humanClick(page, m, page.getByRole('button', { name: 'Redact', exact: true }), 20);
    await humanCanvasDrag(page, m, 0.11, 0.595, 0.89, 0.635, 26);
    await sleep(650);

    // 2. Open detected AcroForm Fields dialog, fill Organization & check Flatten
    const formsBtn = page.getByRole('button', { name: /Form fields/ }).first();
    await humanClick(page, m, formsBtn, 20);
    await page.waitForSelector('[data-testid="form-fields-dialog"]', { timeout: 10000 });
    await sleep(350);

    const companyInput = page.getByLabel('company');
    await humanClick(page, m, companyInput, 16);
    await page.keyboard.type('Solveran Digital Ltd.', { delay: 32 });
    await sleep(350);

    const flattenCheck = page.getByLabel('Flatten form on export');
    await humanClick(page, m, flattenCheck, 16);
    await sleep(350);

    await humanClick(page, m, page.getByRole('button', { name: 'Done', exact: true }), 16);
    await sleep(900);
  });

  // =========================================================================
  // CLIP 05: Toolbox Part A — AES-256 Protect, Unlock, Merge & Split
  // =========================================================================
  await recordClip(browser, 'clip-05-toolbox-security-org', async (page, m) => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await sleep(300);
    await humanClick(page, m, page.getByRole('button', { name: 'Toolbox', exact: true }), 18);
    await page.waitForSelector('[data-testid="tools-workspace"]', { timeout: 15000 });
    await sleep(350);

    const nav = page.getByRole('navigation', { name: 'Toolbox tools' });

    // 1. Unlock AES-256 encrypted PDF (default open tab is Unlock PDF)
    await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(
      join(fixturesDir, 'confidential-contract-locked.pdf'),
    );
    await page.waitForSelector('[data-testid="tool-file-list"]');
    const unlockPwd = page.locator('[data-testid="unlock-password"]');
    await humanClick(page, m, unlockPwd, 16);
    await page.keyboard.type('solveran-2026', { delay: 30 });
    await humanClick(page, m, page.getByTestId('unlock-run'), 14);
    await page.waitForSelector('[data-testid="tool-results"]', { timeout: 30000 });
    await sleep(750);

    // 2. Protect PDF with AES-256
    await humanClick(page, m, nav.getByRole('button', { name: 'Protect PDF', exact: true }), 16);
    await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(
      join(fixturesDir, 'demo-proposal.pdf'),
    );
    await page.waitForSelector('[data-testid="tool-file-list"]');
    const protectPwd = page.locator('[data-testid="protect-user-password"]');
    await humanClick(page, m, protectPwd, 16);
    await page.keyboard.type('StrongPass#2026', { delay: 28 });
    await humanClick(page, m, page.getByTestId('protect-run'), 14);
    await page.waitForSelector('[data-testid="tool-results"]', { timeout: 30000 });
    await sleep(750);

    // 3. Merge PDFs
    await humanClick(page, m, nav.getByRole('button', { name: 'Merge PDFs', exact: true }), 16);
    await page.locator('[data-testid="tool-file-input"]').first().setInputFiles([
      join(fixturesDir, 'demo-proposal.pdf'),
      join(fixturesDir, 'demo-appendix.pdf'),
    ]);
    await page.waitForSelector('[data-testid="tool-file-list"]');
    await sleep(300);
    await humanClick(page, m, page.getByTestId('merge-run'), 14);
    await page.waitForSelector('[data-testid="tool-results"]', { timeout: 30000 });
    await sleep(750);

    // 4. Split PDF
    await humanClick(page, m, nav.getByRole('button', { name: 'Split PDF', exact: true }), 16);
    await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(
      join(fixturesDir, 'demo-proposal.pdf'),
    );
    await page.waitForSelector('[data-testid="tool-file-list"]');
    const splitInput = page.getByTestId('split-ranges');
    await humanClick(page, m, splitInput, 14);
    await splitInput.fill('1-2, 3');
    await humanClick(page, m, page.getByTestId('split-run'), 14);
    await page.waitForSelector('[data-testid="tool-results"]', { timeout: 30000 });
    await sleep(850);
  });

  // =========================================================================
  // CLIP 06: Toolbox Part B — Compress (Real Before/After), PDF<->Images, & Bengali OCR
  // =========================================================================
  await recordClip(browser, 'clip-06-toolbox-compress-ocr', async (page, m) => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Toolbox', exact: true }).click();
    await page.waitForSelector('[data-testid="tools-workspace"]', { timeout: 15000 });
    await sleep(300);

    const nav = page.getByRole('navigation', { name: 'Toolbox tools' });

    // 1. Compress PDF with real before -> after byte reduction
    await humanClick(page, m, nav.getByRole('button', { name: 'Compress PDF', exact: true }), 16);
    await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(
      join(fixturesDir, 'annual-audit-uncompressed.pdf'),
    );
    await page.waitForSelector('[data-testid="tool-file-list"]');
    await page.getByLabel('Preset').selectOption('high');
    await sleep(250);
    await humanClick(page, m, page.getByTestId('compress-run'), 14);
    await page.waitForSelector('[data-testid="tool-results"]', { timeout: 30000 });
    const compressSummary = await page.getByTestId('tool-results').textContent();
    console.log(`    Compress readout: ${compressSummary?.trim()}`);
    await sleep(1100);

    // 2. PDF -> Images
    await humanClick(page, m, nav.getByRole('button', { name: 'PDF → Images', exact: true }), 16);
    await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(
      join(fixturesDir, 'demo-proposal.pdf'),
    );
    await page.waitForSelector('[data-testid="tool-file-list"]');
    await humanClick(page, m, page.getByTestId('pdf-to-images-run'), 14);
    await page.waitForSelector('[data-testid="tool-results"]', { timeout: 30000 });
    await sleep(850);

    // 3. Images -> PDF
    await humanClick(page, m, nav.getByRole('button', { name: 'Images → PDF', exact: true }), 16);
    await page.locator('[data-testid="tool-file-input"]').first().setInputFiles([
      join(fixturesDir, 'architecture-card.png'),
      join(fixturesDir, 'bangla-notice-scan.png'),
    ]);
    await page.waitForSelector('[data-testid="tool-file-list"]');
    await humanClick(page, m, page.getByTestId('images-to-pdf-run'), 14);
    await page.waitForSelector('[data-testid="tool-results"]', { timeout: 30000 });
    await sleep(850);

    // 4. Client-Side Bengali OCR
    await humanClick(page, m, nav.getByRole('button', { name: 'OCR', exact: true }), 16);
    await page.locator('[data-testid="tool-file-input"]').first().setInputFiles(
      join(fixturesDir, 'bangla-scanned-notice.pdf'),
    );
    await page.waitForSelector('[data-testid="tool-file-list"]');
    const langSelect = page.locator('form[aria-label="OCR"] select').first();
    await moveToLocator(page, m, langSelect, 14);
    await langSelect.selectOption('ben');
    await sleep(500);
    await humanClick(page, m, page.getByTestId('ocr-run'), 14);
    await page.waitForSelector('[data-testid="tool-results"]', { timeout: 180000 });
    const ocrSummary = await page.getByTestId('tool-results').textContent();
    console.log(`    Bengali OCR readout: ${ocrSummary?.trim()}`);
    await sleep(1300);
  });

  // =========================================================================
  // CLIP 07: Dark Mode Toggle, Offline PWA Capability & Final PDF Export Download
  // =========================================================================
  await recordClip(browser, 'clip-07-darkmode-export', async (page, m) => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await sleep(500);

    // 1. Toggle Light -> Dark theme smoothly on Landing Hero
    const themeBtn = page.getByRole('button', { name: /theme/i }).first();
    await humanClick(page, m, themeBtn, 22);
    await sleep(850);

    // Hover over Offline PWA trust pill on Dark Hero
    const pwaPill = page.getByText('100% Offline PWA').first();
    await moveToLocator(page, m, pwaPill, 20);
    await sleep(600);

    // 2. Open Proposal PDF in sleek Dark Mode Studio
    await moveToLocator(page, m, page.locator('[data-testid="dropzone"]').first(), 18);
    await page.setInputFiles('[data-testid="dropzone-input"]', join(fixturesDir, 'demo-proposal.pdf'));
    await page.waitForSelector('[data-testid="page-canvas"]', { timeout: 20000 });
    await sleep(1600);

    // Quick Stamp APPROVED in Dark Mode & click Export PDF
    await humanClick(page, m, page.getByRole('button', { name: 'Stamp', exact: true }), 18);
    await humanCanvasClick(page, m, 0.68, 0.22, 18);
    await sleep(400);

    const exportBtn = page.getByRole('button', { name: 'Export PDF', exact: true });
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 30000 }),
      humanClick(page, m, exportBtn, 20),
    ]);
    await download.saveAs(join(rawDir, 'verified-dark-export.pdf'));
    console.log(`    Dark mode export verified: ${download.suggestedFilename()}`);
    await sleep(1100);
  });
} finally {
  await browser.close();
  server.kill('SIGTERM');
}

console.log('\nAll 7 modular 1080p30 clips recorded and transcoded to video/public/clips/!');
