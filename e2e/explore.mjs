/**
 * Exploratory live session: walk the editing flows the way a user does and
 * screenshot every step, so "nothing can be edited" can be located precisely.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const BASE = process.argv[2] ?? 'http://localhost:4321';
const FIXTURE = process.argv[3] ?? 'rich.pdf';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
p.on('pageerror', (e) => errors.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await p.goto(BASE, { waitUntil: 'networkidle' });
await p.setInputFiles('[data-testid="dropzone-input"]', join(here, 'fixtures', FIXTURE));
await p.waitForSelector('[data-testid="page-canvas"]', { timeout: 20000 });
await sleep(2500);
await p.screenshot({ path: join(here, 'artifacts', `70-${FIXTURE}-open.png`) });

const canvas = p.locator('[data-testid="page-canvas"]').first();
const box = await canvas.boundingBox();
const state = async (tag) => {
  const badge = await p.locator('[data-testid="thumbnail-badge"]').first().textContent().catch(() => '0');
  const inspector = await p.locator('[data-testid="inspector-empty"]').count().catch(() => -1);
  console.log(`${tag}: badge=${badge} inspectorEmpty=${inspector}`);
};

// A) Text tool on existing text (the headline at ~y 770).
await p.getByRole('button', { name: 'Add text', exact: true }).click();
await p.mouse.click(box.x + 150, box.y + 70);
await sleep(900);
await state('A: click headline with text tool');
console.log('  annotation text value:', await p.getByLabel('Annotation text').inputValue().catch((e) => 'ERR ' + e.message));
await p.screenshot({ path: join(here, 'artifacts', `71-${FIXTURE}-text.png`) });

// B) Select tool on that new annotation, then drag it.
await p.getByRole('button', { name: 'Select', exact: true }).click();
await p.mouse.move(box.x + 150, box.y + 85);
await p.mouse.down();
await p.mouse.move(box.x + 220, box.y + 140, { steps: 8 });
await p.mouse.up();
await sleep(500);
await p.screenshot({ path: join(here, 'artifacts', `72-${FIXTURE}-drag.png`) });
await state('B: after select-drag');

// C) Image insert flow.
await p.getByRole('button', { name: 'Insert image', exact: true }).click();
await p.mouse.click(box.x + 420, box.y + 620);
await sleep(600);
await state('C: image tool placed');
await p.screenshot({ path: join(here, 'artifacts', `73-${FIXTURE}-image.png`) });
const replaceBtn = p.getByLabel('Replace image');
console.log('  Replace image visible:', await replaceBtn.isVisible().catch(() => false));
if (await replaceBtn.isVisible().catch(() => false)) {
  await p.setInputFiles('input[type=file]', join(here, 'fixtures', 'tiny.png')).catch(() => {});
}

// D) Try the form panel.
console.log('  Forms button count:', await p.getByRole('button', { name: /Form fields/ }).count());
if (await p.getByRole('button', { name: /Form fields/ }).count()) {
  await p.getByRole('button', { name: /Form fields/ }).click();
  await sleep(400);
  await p.screenshot({ path: join(here, 'artifacts', `74-${FIXTURE}-form.png`) });
  console.log('  form dialog visible:', await p.getByTestId('form-fields-dialog').isVisible().catch(() => false));
  await p.getByRole('button', { name: 'Done' }).click().catch(() => {});
}

console.log('errors:', errors.length ? errors.slice(0, 5) : 'none');
await b.close();
