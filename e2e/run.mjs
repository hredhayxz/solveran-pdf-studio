/**
 * Live end-to-end runner.
 *
 * Builds fixtures, serves the production bundle with `vite preview`, then
 * drives a real Chromium against it. Exits non-zero if any check fails, so it
 * can gate a release the same way the unit suite does.
 *
 * Usage:
 *   npm run test:e2e            # build first: npm run build
 *   node e2e/run.mjs --keep     # leave the preview server running
 *
 * Playwright's browser must be installed once: npx playwright install chromium
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const PORT = Number(process.env.E2E_PORT ?? 4321);
const BASE = `http://localhost:${PORT}`;
const keep = process.argv.includes('--keep');

const run = (command, args, options = {}) =>
  new Promise((resolve) => {
    const child = spawn(command, args, { stdio: 'inherit', cwd: root, ...options });
    child.on('exit', (code) => resolve(code ?? 1));
  });

async function waitForServer(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2_000) });
      if (response.ok) return true;
    } catch {
      /* not up yet */
    }
    await sleep(250);
  }
  return false;
}

if (!existsSync(join(root, 'dist', 'index.html'))) {
  console.error('dist/index.html is missing — run `npm run build` first.');
  process.exit(1);
}

const fixturesDir = join(here, 'fixtures');
const fixturesReady =
  existsSync(fixturesDir) && readdirSync(fixturesDir).includes('locked.pdf');
if (!fixturesReady) {
  console.log('generating PDF fixtures…');
  const code = await run('node', [join(here, 'make-fixtures.mjs')]);
  if (code !== 0) process.exit(code);
}

console.log(`starting preview server on ${BASE}…`);
const server = spawn(
  'npx',
  ['vite', 'preview', '--port', String(PORT), '--strictPort'],
  { stdio: 'ignore', cwd: root },
);

const stopServer = () => {
  if (!server.killed) server.kill('SIGTERM');
};
process.on('exit', stopServer);
process.on('SIGINT', () => {
  stopServer();
  process.exit(130);
});

if (!(await waitForServer(BASE))) {
  console.error('preview server did not start in time.');
  stopServer();
  process.exit(1);
}

const script = process.env.E2E_SCRIPT
  ? join(root, process.env.E2E_SCRIPT)
  : join(here, 'live-test.mjs');
const code = await run('node', [script, BASE]);

if (!keep) stopServer();
process.exit(code);