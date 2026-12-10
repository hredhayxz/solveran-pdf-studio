import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const here = dirname(fileURLToPath(import.meta.url));
const BASE = process.argv[2] ?? 'http://localhost:4321';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto(BASE, { waitUntil: 'networkidle' });
await p.setInputFiles('[data-testid="dropzone-input"]', join(here, 'fixtures', 'rich.pdf'));
await p.waitForSelector('[data-testid="page-canvas"]');
await sleep(2200);

const canvas = p.locator('[data-testid="page-canvas"]').first();
const box = await canvas.boundingBox();
await p.getByRole('button', { name: 'Add text', exact: true }).click();
await p.mouse.click(box.x + 150, box.y + 70);
await sleep(700);

const field = p.getByLabel('Annotation text');
console.log('value after create:', JSON.stringify(await field.inputValue()));

await field.click();
console.log('focused tag:', await p.evaluate(() => document.activeElement?.tagName));
await p.keyboard.press('Meta+A');
await p.keyboard.type('ALPHA', { delay: 60 });
await sleep(500);
console.log('value after keyboard:', JSON.stringify(await field.inputValue()));

await field.fill('BRAVO');
await sleep(500);
console.log('value after fill:', JSON.stringify(await field.inputValue()));
await p.screenshot({ path: join(here, 'artifacts', '80-display.png') });

// Inspect the canvas pixels in the headline region before/after.
const inkAtTop = async () => p.evaluate(() => {
  const c = document.querySelector('[data-testid="page-canvas"]');
  const ctx = c.getContext('2d');
  const d = ctx.getImageData(0, 0, c.width, Math.min(200, c.height)).data;
  let dark = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i+3] > 10 && d[i] < 120) dark++;
  return dark;
});
console.log('dark pixels near top:', await inkAtTop());

// What does the store think? (expose via the inspector text only)
console.log('final input:', JSON.stringify(await field.inputValue()));

// Does blur/commit keep it?
await p.mouse.click(box.x + 500, box.y + 700);
await sleep(400);
console.log('after blur input still present:', await p.getByLabel('Annotation text').count());
await p.screenshot({ path: join(here, 'artifacts', '81-after-blur.png') });
await b.close();
