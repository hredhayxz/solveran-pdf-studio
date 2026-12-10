import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const here = dirname(fileURLToPath(import.meta.url));
const BASE = process.argv[2] ?? 'https://pdf.solveran.com';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto(BASE, { waitUntil: 'networkidle' });
await p.setInputFiles('[data-testid="dropzone-input"]', join(here, 'fixtures', 'rich.pdf'));
await p.waitForSelector('[data-testid="page-canvas"]');
await sleep(2000);
const badge = async () => {
  const n = p.locator('[data-testid="thumbnail-badge"]').first();
  return (await n.count()) ? Number(await n.textContent()) : 0;
};
const box = await p.locator('[data-testid="page-canvas"]').first().boundingBox();
console.log('canvas box:', box, 'viewport 1440x900');
for (const [tool, inspect] of [['Add link','Link URL'],['Text field','Field name'],['Checkbox','Field name'],['Comment','Annotation text'],['Stamp','Annotation text']]) {
  const before = await badge();
  await p.getByRole('button', { name: tool, exact: true }).click();
  await p.mouse.click(box.x + box.width * 0.5, box.y + 400);
  await sleep(500);
  const after = await badge();
  const ctrl = await p.getByLabel(inspect).count();
  console.log(`${tool.padEnd(12)} badge ${before}→${after}  inspector[${inspect}] = ${ctrl}`);
  await p.screenshot({ path: join(here, 'artifacts', `diag-${tool.replace(/\s+/g,'-')}.png`) });
  await p.getByRole('button', { name: 'Select', exact: true }).click();
}
await b.close();
