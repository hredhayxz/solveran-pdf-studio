# Master Prompt — Solveran PDF Studio live-test & fix loop

Paste the fenced block at the end of this document into a fresh Claude Code session
started in the repository root (`solveran-pdf-studio`). It tells the agent how to run
the app in a real browser, find what is actually broken, fix it without weakening the
tests, and ship it.

---

## Before you paste — what you need

| Requirement | Command / check |
| --- | --- |
| Repository root | `cd "…/solveran-pdf-studio"` |
| Clean `main` | `git status` shows no changes |
| Node 22 | `node -v` |
| Dependencies | `npm ci` |
| Chromium for the browser suite (once) | `npx playwright install chromium` |
| Cloudflare deploy (optional) | `npx wrangler whoami` must be authenticated |
| Live site | <https://pdf.solveran.com> |

## What is already verified

These pass today and the agent should not regress them:

- `npm run typecheck` — clean.
- `npm run test` — **430 tests / 30 suites** (1 skipped by design).
- `npm run build` + `npm run check:bundle` — initial payload **110.8 KB gzipped**, budget 120 KB.
- `npm run test:e2e` — **67 checks** in real Chromium, including the flows that unit tests
  cannot see: canvas rasterisation, the qpdf WASM engine, downloads, and the responsive matrix.

Recently fixed (do not reintroduce):

1. Every toolbar button has its own Material Symbols glyph — no two tools share an icon.
2. The tool rail is one scrolling row on desktop and two rows on a phone (it used to wrap
   into four rows and eat ~40 % of the viewport).
3. An oversized first page is fitted to the stage on open and follows resizes while the zoom
   is still the stage's own choice.
4. qpdf WASM now boots in browsers and Web Workers (`createModule is not defined`).
5. The toolbox exists: Unlock, Protect, Merge, Split, Extract, Compress, Images→PDF,
   Watermark, Page numbers.
6. Clicking text that is already on the page turns it into an editable run over a whiteout,
   as one undo step.
7. The stale "PDF engine lands in the next milestone" dropzone copy is gone.

## Known gaps (the honest next-work list)

Work through these with live tests; they are the highest-value remaining items.

| Area | Gap |
| --- | --- |
| Inline text | Position and size match the original run; **font family/colour do not** — the export falls back to Helvetica. Multi-run lines (one sentence split across several text items) edit only the clicked run. |
| Forms | New text fields/checkboxes can be added and exported as real AcroForm fields, but **existing** AcroForm fields in an incoming PDF are not detected, displayed, or fillable. |
| OCR | Produces a TXT download. The spec also promises a **searchable text layer** written into the PDF. |
| Watermark | Text watermarks only; no image watermark. |
| Merge | One shared password field for all inputs, so two files with *different* passwords cannot be merged in one pass. |
| Browser coverage | Only Chromium is automated. Safari (IndexedDB, canvas, PWA install) and Firefox are untested. |
| Scale | No stress test at 100+ pages or 50 MB+ files in the browser. |
| PWA offline | The service worker is generated and precached, but "turn off the network and use every tool" has not been machine-verified. |

Do not silently drop a gap from this list — either fix it and delete the row, or leave it
visible in the README so the feature cards stay honest.

## The live-test loop (repeat until green)

```bash
# 1. Clean slate
git checkout main && git pull origin main && git status

# 2. Baseline — must be green before anything else
npm ci
npm run typecheck
npm run test
npm run build
npm run check:bundle

# 3. Real browser
npm run test:e2e          # starts vite preview on :4321 and drives Chromium

# 4. Inspect evidence
open e2e/artifacts/        # screenshots + report.json from the last run
```

When a check fails:

1. Reproduce it by hand if possible (`npm run dev`, then open <http://localhost:5173>).
2. Write a **failing test first** — a unit test if it is logic, an `e2e/live-test.mjs` check
   if it needs a real browser.
3. Fix the cause, not the assertion. Never loosen a check to make it pass.
4. Re-run the whole loop. A fix that breaks another check is not a fix.
5. Commit one logical change at a time (see the rules below).

## Verification matrix

Walk every row in the browser; add an automated check for anything that fails twice.

### Files & corruption
- [ ] 0-byte file, non-PDF renamed to `.pdf`, truncated PDF, 100+ page PDF.
- [ ] Mixed orientations (A4 portrait + Letter landscape) and pages rotated 90/180/270.
- [ ] A password-protected PDF with wrong → correct password.

### Editor
- [ ] Open → canvas shows real page pixels (not a blank white rectangle).
- [ ] Every tool bar button is visually distinct; tooltips match behaviour.
- [ ] Draw pen / rectangle / ellipse / arrow / line / highlighter / whiteout / redact.
- [ ] Text tool on existing text → whiteout + editable copy in **one** undo step.
- [ ] Text tool on empty space → blank editable box.
- [ ] Stamp presets, signature draw/type/upload, image insert.
- [ ] Select + drag an annotation; Delete removes it; zoom 25 %–400 %; fit width.
- [ ] Reorder / rotate / duplicate / delete / insert blank / insert from PDF.
- [ ] Undo/redo across 20+ mixed operations.
- [ ] Export → re-open the downloaded file and confirm every annotation survives.
- [ ] Redaction: export a redacted page and confirm the underlying text is gone
      (select-all in the exported PDF should not reveal it).

### Toolbox
- [ ] Unlock with wrong password → inline error, no crash; correct password → downloadable
      copy that opens without a password.
- [ ] Protect → the output asks for the password; permissions behave as chosen.
- [ ] Merge two files → page count is the sum, order matches the list.
- [ ] Split ranges / every N / odd-even → ZIP downloads and unpacks.
- [ ] Invalid ranges (`0`, `-5`, `999-1000`, `abc`, `5-2`, empty) each show a readable
      message — never a raw exception.
- [ ] Compress → the size readout matches the downloaded file.
- [ ] Images → PDF (PNG, JPEG, WebP) → page size/orientation/margin honoured.
- [ ] Watermark and page numbers appear where the options say.

### Responsive & theme
- [ ] 320, 375, 390, 768, 1024, 1440, 2560 px: **zero horizontal page scroll** on landing,
      editor and toolbox.
- [ ] The toolbar never takes more than ~15 % of a phone viewport.
- [ ] A page wider than the stage is fitted on open and after rotating the device.
- [ ] System / Light / Dark cycle, persists across reload, no white flash in dark mode.
- [ ] Mobile drawers (Pages, Properties, toolbox rail) open, trap nothing, and close.

### PWA & performance
- [ ] Lighthouse or DevTools: installable, service worker active.
- [ ] DevTools → Network → Offline: the app still loads and tools still work.
- [ ] `npm run check:bundle` stays under the 120 KB gzipped budget.

## Hard rules

- **Git author:** `git config user.name "hredhayxz"` and the existing email. Every commit is
  authored by `hredhayxz`. **Never** add `Co-Authored-By: Claude`, "Generated with Claude
  Code", or any AI mention to commits, PRs, code comments or the README.
- **Branch lifecycle:** `main` → `fix/<slug>` → tests green → commit → push → PR → merge →
  delete branch. Never commit straight to `main`.
- **Everything stays client-side.** No uploads, no backend, no analytics, no tracking, no
  third-party runtime requests beyond the existing Tessdata/CDN cache entries.
- **Never weaken a test to make a build pass.** If a test is wrong, say why in the commit.
- **Bundle budget is a hard gate.** New UI belongs in a lazy chunk unless it is on the
  landing critical path.
- **Keep the README honest.** If a feature card promises something the code does not do,
  either implement it or change the copy in the same commit.

## Deployment

```bash
# After a green `npm run test:all` on main:
npm run build
npx wrangler pages deploy dist --project-name=solveran-pdf-studio --branch=main
curl -s -o /dev/null -w '%{http_code}\n' https://pdf.solveran.com   # expect 200
```

If `wrangler whoami` is not authenticated, run `npx wrangler login` (it opens the browser)
and retry once. Do not deploy from a red build.

## What to report back

For each iteration, report:

1. The exact command run and its result (pass/fail counts, failing check name).
2. The defect, with the file and line that caused it.
3. The fix, and the test that now covers it.
4. Screenshots from `e2e/artifacts/` when the change is visual.
5. Anything you chose not to fix, and why.

---

## The prompt

```text
You are the Staff Engineer + QA Lead for Solveran PDF Studio
(https://pdf.solveran.com) — a 100% client-side, offline-capable, zero-backend
PWA PDF editor and utility suite in this repository.

Your job in this session: run the application in a REAL browser, find everything
that does not actually work, fix it properly, and leave the repository green.

NON-NEGOTIABLE RULES
1. Git identity is `hredhayxz` (existing email). Every commit and PR is authored
   by hredhayxz only. Never add "Co-Authored-By: Claude", "Generated with
   Claude Code", or any AI/Claude mention to commits, PRs, comments or README.
2. Work on a branch: `git checkout main && git pull`, then `git checkout -b
   fix/<slug>`. Commit one logical change at a time, push, open a PR, merge,
   delete the branch. Never commit straight to main.
3. Never weaken or delete a test to make a build pass. If a test encodes wrong
   behaviour, rewrite it and explain why in the commit message.
4. Everything stays 100% client-side. No uploads, no backend, no telemetry, no
   new runtime network calls without an explicit, documented reason.
5. The initial payload must stay under 120 KB gzipped (`npm run check:bundle`).
   New UI goes in a lazy chunk unless it is on the landing critical path.
6. Keep the README and the landing feature cards truthful. If the copy promises
   something the code does not do, either implement it or fix the copy in the
   same commit.

START HERE (every session)
  npm ci
  npm run typecheck
  npm run test          # 430 tests / 30 suites — must be green
  npm run build
  npm run check:bundle  # 110.8 KB gzipped, budget 120 KB
  npm run test:e2e      # 67 checks in real Chromium — must be green

If anything above is red, stop and fix that first.

HOW TO TEST LIVE
- `npm run test:e2e` starts `vite preview` on :4321 and drives Chromium through
  the real flows: open a PDF, verify the canvas raster actually painted, draw,
  undo/redo, edit existing text, export and re-parse the file, page operations,
  unlock/merge/split/convert in the toolbox, and the responsive/toolbar/fit
  matrix at 320/375/768/1024/1440/2560 px.
- Evidence lands in `e2e/artifacts/` (screenshots + report.json). Read the
  screenshots — a check can pass while the UI still looks wrong.
- For hands-on inspection use `npm run dev` (http://localhost:5173).
- When something fails: reproduce it, then write a FAILING test first (a Vitest
  unit/UI test for logic, a new check in `e2e/live-test.mjs` for anything that
  needs a real browser), then fix the cause, then re-run the whole loop.
- Add a browser check for any defect that only appears in a real browser. The
  qpdf WASM engine was completely dead in browsers while every Node test passed
  — that class of bug must be impossible to ship again.

VERIFY AT LEAST THIS MATRIX
Files: 0-byte, non-PDF renamed to .pdf, truncated PDF, 100+ pages, mixed
orientations, 90/180/270 rotations, encrypted with wrong then correct password.
Editor: every tool visually distinct and behaving as labelled; draw all shapes;
text tool on EXISTING text (whiteout + editable copy, one undo step) and on empty
space; stamps; signature draw/type/upload; image insert; select/drag/delete;
zoom and fit; reorder/rotate/duplicate/delete/insert pages; undo/redo across 20+
mixed operations; export and re-open the result to confirm annotations survive;
redaction export must strip the underlying text, not just paint a black box.
Toolbox: unlock (wrong → inline error, correct → password-free copy); protect;
merge order and page count; split by ranges / every N / odd-even; every invalid
range ("0", "-5", "999-1000", "abc", "5-2", empty) shows a readable message;
compress size readout matches the file; images→PDF page size/orientation/margin;
watermark and page numbers.
UX: zero horizontal page scroll at 320/375/390/768/1024/1440/2560 px on landing,
editor and toolbox; toolbar under ~15% of a phone viewport; page fits the stage
on open and after resize; System/Light/Dark persists across reload with no white
flash; mobile drawers open and close cleanly; offline (DevTools → Network →
Offline) still loads and still works.

KNOWN GAPS — treat as the backlog, and do not hide them
1. Inline text editing matches position and size, not font family or colour
   (export falls back to Helvetica); multi-run sentences edit only the clicked run.
2. Existing AcroForm fields in an incoming PDF are not detected, shown or filled.
3. OCR downloads TXT but does not write a searchable text layer into the PDF.
4. Watermark is text-only (no image watermark).
5. Merge shares one password across all inputs, so two differently-locked files
   cannot be merged in one pass.
6. Only Chromium is automated — Safari and Firefox are untested.
7. No stress test at 100+ pages or 50 MB+ files.
8. PWA offline behaviour is generated but not machine-verified.

DELIVERY
- Branch → fix → tests → commit → push → PR → merge → delete branch.
- After a fully green `npm run test && npm run build && npm run check:bundle &&
  npm run test:e2e` on main, deploy:
      npx wrangler pages deploy dist --project-name=solveran-pdf-studio --branch=main
  then confirm `curl -s -o /dev/null -w '%{http_code}' https://pdf.solveran.com`
  returns 200.
- Report per iteration: command run, result, the defect with file:line, the fix,
  the test that now covers it, and any gap you deliberately left open.
```