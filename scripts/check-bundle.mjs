#!/usr/bin/env node
/**
 * Bundle-budget gate: the initial page payload — entry JS plus every chunk
 * Vite modulepreloads with it (static imports), the CSS bundle, and the HTML
 * itself — must stay under 120 KB gzipped so the landing page paints
 * instantly. Heavy engines (pdf.js, pdf-lib, qpdf-wasm, tesseract.js) are
 * lazy chunks fetched only when a tool opens; they are reported for
 * visibility but excluded from the budget.
 *
 * Usage: npm run check:bundle   (after `npm run build`)
 */
import { gzipSync } from 'node:zlib';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DIST = join(process.cwd(), 'dist');
const BUDGET_BYTES = 120 * 1024;

const gzipSize = (file) => gzipSync(readFileSync(file)).length;

const htmlPath = join(DIST, 'index.html');
const html = readFileSync(htmlPath, 'utf8');

/** Assets referenced from index.html: script src + modulepreload + stylesheets. */
const referenced = new Set(['index.html']);
for (const match of html.matchAll(/(?:src|href)="(?:\.\/|\/)?(assets\/[^"]+\.(?:js|css))"/g)) {
  referenced.add(match[1]);
}

const allAssets = readdirSync(join(DIST, 'assets')).map((name) => `assets/${name}`);
const initial = [...referenced].filter((f) => f !== 'index.html');
const lazy = allAssets.filter((f) => !referenced.has(f));

// Fail loudly if the HTML shape ever drifts (e.g. a Vite upgrade changes
// output naming): an empty extraction would make this gate pass vacuously.
if (!initial.some((f) => f.endsWith('.js')) || !initial.some((f) => f.endsWith('.css'))) {
  console.error(
    'FAIL: could not parse the initial JS+CSS payload out of dist/index.html ' +
      '(build shape changed?). Refusing to pass the budget gate vacuously. Parsed: ' +
      JSON.stringify([...referenced]),
  );
  process.exit(1);
}
const unbudgetedJs = lazy.filter((f) => f.endsWith('.js') && !html.includes(f.split('/').pop()));
if (unbudgetedJs.length === allAssets.filter((f) => f.endsWith('.js')).length) {
  console.error('FAIL: every JS chunk looks lazy — entry chunk missing from index.html.');
  process.exit(1);
}

let total = gzipSize(htmlPath);
console.log(`${gzipSize(htmlPath).toLocaleString().padStart(9)} B gz  index.html`);

let failed = false;
for (const rel of initial) {
  const size = gzipSize(join(DIST, rel));
  total += size;
  console.log(`${size.toLocaleString().padStart(9)} B gz  ${rel}  (initial)`);
}

console.log('---');
console.log(`${total.toLocaleString().padStart(9)} B gz  INITIAL PAYLOAD / ${BUDGET_BYTES.toLocaleString()} B budget`);
if (total > BUDGET_BYTES) {
  console.error('FAIL: initial payload exceeds the 120 KB gzipped budget.');
  failed = true;
}

console.log('--- lazy chunks (not budgeted) ---');
for (const rel of lazy.sort((a, b) => statSync(join(DIST, b)).size - statSync(join(DIST, a)).size)) {
  console.log(`${gzipSize(join(DIST, rel)).toLocaleString().padStart(9)} B gz  ${rel}`);
}

if (failed) process.exit(1);
console.log('OK: initial payload within budget.');
