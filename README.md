# Solveran PDF Studio

[![CI/CD](https://github.com/hredhayxz/solveran-pdf-studio/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/hredhayxz/solveran-pdf-studio/actions/workflows/ci-cd.yml)

**A blazing-fast, 100% client-side, offline-capable PWA PDF editor and all-in-one PDF utility suite.**
Zero uploads. Zero backend. Zero limits. Your files never leave your device.

🌐 **Live at [`https://pdf.solveran.com`](https://pdf.solveran.com)** (Cloudflare Pages project
`solveran-pdf-studio`, production alias
[`https://solveran-pdf-studio.pages.dev`](https://solveran-pdf-studio.pages.dev)) —
installable as an app, fully usable offline.

Built by [Md Alhaz Mondal Hredhay (`@hredhayxz`)](https://github.com/hredhayxz) · Solveran

---

## Why

Every mainstream PDF tool uploads your documents to a server. Solveran PDF Studio takes the opposite
approach: the entire suite is a static web app that ships a PDF engine to your browser. Parsing,
rendering, editing, encryption, compression, and OCR all execute locally via WebAssembly and
HTML5 Canvas. There is no server to trust, no file to leak, and no quota to hit — and once
installed, it works with the network completely off.

## Feature roadmap

| Milestone | Branch | Status |
| --- | --- | --- |
| Bootstrap: Vite + React + TS + Tailwind + M3 tokens + offline PWA | `feat/bootstrap-m3-pwa` | ✅ Merged |
| Zero-touch CI/CD (PR validation + auto-deploy to Cloudflare Pages) | `feat/ci-cd-pipeline` | ✅ Merged |
| Animated M3 landing page (hero dropzone, features, privacy, developer profile) | `feat/landing-privacy-developer` | ✅ Merged |
| PDF core engine + Web Workers (unlock/encrypt AES-256, merge/split/compress) | `feat/pdf-core-password-engine` | ✅ Merged |
| Interactive visual editor (thumbnails, text edit, annotations, signatures, redaction, forms) | `feat/interactive-pdf-editor` | ✅ Merged |
| Conversions + client-side OCR + keyboard shortcuts + E2E regression | `feat/conversions-ocr-cloudflare` | ✅ Merged |
| `pdf.solveran.com` custom domain verification | — | ✅ Live (`https://pdf.solveran.com`) |
| Editor usability repair: per-tool icons, one-row rail, auto fit, qpdf-in-browser fix | `fix/editor-usability` | ✅ Merged |
| Toolbox: unlock · protect · merge · split · extract · compress · images→PDF · watermark · page numbers | `feat/toolbox` | ✅ Merged |
| Inline editing of text already on the page (whiteout + editable copy, one undo step) | `feat/inline-text-edit` | ✅ Merged |
| Real-browser E2E gate (`npm run test:e2e`) | `test/e2e-live` | ✅ Merged |
| Independent defect audit: 180° rotation, password logging, signature reuse, id collisions | `fix/audit` | ✅ Merged |
| Brand identity: logo mark, animated hero, developer socials, Light default | `feat/brand` | ✅ Merged |
| Existing AcroForm fields: detect, fill, re-create, flatten | `feat/forms` | ✅ Merged |
| OCR searchable layer · image watermarks · per-file merge passwords | `feat/gaps` | ✅ Merged |
| Verification: offline PWA, 120-page document, cross-browser smoke | `test/verification` | ✅ Merged |
| Live defect hunt: inspector edits, image tool, signature placement, OCR worker | `fix/live-editing` | ✅ Merged |
| Exhaustive live coverage suite (`npm run test:live`) | `test/coverage` | ✅ Merged |
| Colour matching · editor-created radio/dropdown fields · 50 MB stress | `feat/complete` | ✅ Merged |

## Landing page

The `pdf.solveran.com` experience is a trust-first, animated M3 landing flow:

- **Hero** — headline, the three trust pills (`Zero Uploads · 100% Offline PWA · Unlimited
  Pages`), an **instant drag-and-drop PDF dropzone** that validates files locally and emits a
  `solveran:open-pdf` event, and an animated document mock with a sweeping scan pass, a
  redaction block and floating capability chips (CSS-only motion, reduced-motion aware).
  Quick-launch chips and the feature cards for toolbox-backed tools open that tool directly.
- **Features grid** — the complete 12-tool catalog (`src/lib/tools.ts` single source of truth:
  editor, security, organize, optimize, convert & extract) as responsive M3 cards
  (1 → 2 → 3 columns).
- **Privacy by architecture** — a visual device → browser → ~~cloud~~ diagram, proof bullets
  (zero server / zero tracking / zero network offline), and the **Install Offline App**
  button.
- **Developer** — profile card for Md Alhaz Mondal Hredhay (`@hredhayxz`) with the GitHub
  avatar bundled locally (no hot-link, works offline) and icon links to GitHub, Facebook
  (`@amhredhay`), LinkedIn, X, LeetCode, Codeforces and a `mailto:` for email.
- **Footer** — tool navigation, privacy summary, keyboard-shortcut guide, an M3 segmented
  **System / Light / Dark** switcher, and a copyright year computed at render time.
- **Brand** — one logo mark (gradient tile, page, folded corner, signature stroke) shared by
  the header, footer, favicon (`public/logo.svg`) and the generated PWA icons.
- **Theme** — Light is the first-visit default; System stays a first-class choice, and an
  explicit pick is always persisted.

## PDF engine (local, lazy, worker-backed)

The entire engine lives behind dynamic imports — zero engine bytes touch the
initial payload — and runs identically on the main thread, inside a Web
Worker, and under test:

| Module | Role | Engine |
| --- | --- | --- |
| `src/lib/pdf/pdfDocumentService.ts` | open/inspect/render/text | pdf.js (standard build in browsers, legacy under Node) |
| `src/lib/pdf/pdfSecurityService.ts` | unlock, AES-256 encrypt + permissions, compress presets | qpdf compiled to WASM (`@jspawn/qpdf-wasm`, injected via `instantiateWasm`) |
| `src/lib/pdf/pdfPageOpsService.ts` | merge, extract/split (ranges / every-N / odd-even), delete, rotate, duplicate, blank insert, reorder, watermark, page numbers, ZIP | pdf-lib + JSZip |
| `src/lib/pdf/rangeParser.ts` | the `1-3, 5, 8-12` grammar with typed errors | pure |
| `src/lib/pdf/workers/pdfWorker.ts` | worker protocol (pure, testable) + entry | — |
| `src/lib/pdf/workers/pdfWorkerClient.ts` | main-thread client, transferable zero-copy hand-off | — |

Password handling: wrong password → typed `PdfPasswordError` with graceful
retry; correct password → permanently decrypted export verified to open
without one; AES-256 encryption applies open passwords plus owner
restrictions (print/copy/modify). Split ranges reject `0`, `-5`, `999-1000`,
`abc`, and `5-2` with actionable messages. Heavy ops (merge, split,
compress, encrypt) run in the `solveran-pdf-worker` module worker so the UI
never blocks.

## Interactive editor

Opening a PDF (hero dropzone or any `solveran:open-pdf` event) switches to the
full editor workspace — itself a lazy chunk, so the landing page stays
instant. Layout: toolbar / thumbnail rail / canvas / inspector, docked on
desktop and drawer-based below `lg`/`xl`.

- **Page operations** — drag-and-drop reordering, rotate ±90/180, duplicate,
  delete (last-page guarded), insert blank, insert pages from another PDF
  (multi-document sources are tracked per page and resolved at export).
- **Tools** — select/move, **inline text editing** (below), whiteout, pen, highlighter, rectangle,
  ellipse, arrow, line, **true redaction**, signature (draw / type / upload,
  persisted in IndexedDB for 1-click reuse), stamps (APPROVED / CONFIDENTIAL /
  DRAFT / FINAL / date), images, comments, hyperlinks (real Link annots),
  AcroForm text fields and checkboxes.
- **Undo/redo** — snapshot history (100 deep) covering annotation and page
  operations; Ctrl/⌘+Z / Shift+Z / Y; Ctrl/⌘+S exports.
- **Zoom** — 25%–400% with crisp devicePixelRatio-aware rendering. An oversized
  first page is fitted to the stage on open and keeps fitting across resizes
  while the zoom is still the one the stage chose — it never fights a zoom you
  set by hand.
- **One row, one glyph per tool** — every tool and action has its own Material
  Symbols glyph (generated from Google's path data, see
  `scripts/fetch-material-icons.mjs`), and the rail is a single scrolling strip
  instead of four wrapped rows on a phone.
- **Edit text already on the page** — pdf.js text runs are extracted into
  un-rotated page space and cached per source page. Clicking one with the text
  tool lays a whiteout exactly over the original run and puts an editable copy
  of the same string, size, **standard-font family** (Helvetica / Times /
  Courier, from pdf.js's style table) and **fill colour** (read from the page's
  operator list) on top, as a single undo step; clicking empty space still adds a blank box. No DOM overlay is used, so
  the canvas keeps its exact pixels.
- **Existing forms** — the AcroForm a PDF already has (text, checkbox, radio,
  dropdown, listbox) is detected on open. A numbered **Forms** button opens a
  panel grouped by page, and the toolbar can add new **radio groups and
  dropdowns** (not just text fields and checkboxes); every value is re-created
  as a real field on export
  (pdf-lib's `copyPages` carries widgets but registers no AcroForm), with a
  one-click **Flatten form** option.
- **True redaction** — pages containing redaction boxes are rasterized at
  export: pdf.js renders the page with the boxes painted black and the page
  content is replaced wholesale by that image, so underlying text is
  genuinely gone from the file. Redaction rasterization is verified in the
  browser (final deployment check); CI covers the routing and all other
  export paths.
- **Export** — pdf-lib vector drawing with MediaBox-aware positioning and
  rotation compensation; real AcroForm fields with entered values; real Link
  annotations; blank pages sized from neighbors; `-edited.pdf` download.

## Conversions & OCR

- **PDF → images** (`imageExportService`) — pages render at 1–4× DPI to
  PNG/JPEG (JPEG flattened onto white, quality 0.1–1) and download as a ZIP
  with ordered names (`page-001.png…`). The canvas raster is browser-only;
  packaging/selection logic runs in CI with a mocked renderer.
- **Images → PDF** (`imageImportService`) — PNG/JPEG/WebP → PDF with
  A4/Letter/fit-to-image pages, auto orientation (landscape for wide
  images), and margins. WebP converts via canvas in the browser; a typed
  error guides node environments.
- **Client-side OCR** (`ocrService`) — pages raster to canvas and recognize
  in tesseract.js's own Web Worker; language data + WASM are cached by the
  service worker (CacheFirst, `cdn-engines`) for offline reuse. Output is
  always a **searchable PDF**: the scan is untouched and every recognized
  word becomes an invisible, selectable text layer. The orchestration
  contract (page selection, progress callbacks, assembly, typed errors) is
  CI-tested against a mocked tesseract; real recognition is verified live.
- **Editor toolbar** — "Images" exports the current document as a PNG ZIP;
  "OCR" recognizes the current page and downloads the edited document as a
  searchable PDF (never a TXT). Shortcuts:
  Ctrl/⌘+O open · Ctrl/⌘+Z undo · Ctrl/⌘+Shift+Z / Y redo · Ctrl/⌘+S
  export.
- **Regression pipeline** — `tests/regression/full-pipeline.test.ts` chains
  merge → split → watermark → page numbers → compress → encrypt → unlock
  with content verification, exactly as a user session crosses tools.

Animations are Framer Motion under **strict LazyMotion** with a never-gate guarantee: sections
render fully visible by default and hand over to the animation runtime only after the
`domAnimation` chunk (51 KB gz, lazy) has loaded — a failed or stalled chunk leaves the page
fully usable in its plain form. Above-the-fold entrances are pure CSS; all motion honors the
OS "reduce motion" preference via `MotionConfig reducedMotion="user"`.

## Toolbox (quick actions)

The toolbox works on a file directly, with no editor session. Reach it from the
header, the hero's **Open the Toolbox** button, a feature card, a quick-launch
chip, or a footer category link.

| Tool | What it does | Engine |
| --- | --- | --- |
| Unlock PDF | Remove an open password, download a permanently unlocked copy | qpdf WASM |
| Protect PDF | AES-256 open password + owner permissions (print / copy / modify) | qpdf WASM |
| Merge PDFs | Combine two or more files in the order you choose, **with a password per file** for differently-locked inputs | pdf-lib |
| Split PDF | Custom ranges (one file per range), every N pages, or odd/even → ZIP | pdf-lib + JSZip |
| Extract pages | Keep exactly the listed pages, in the typed order | pdf-lib |
| Compress PDF | Low / Medium / High presets with an honest before→after size readout | qpdf WASM |
| Images → PDF | PNG / JPEG / WebP → A4, Letter or fit-to-image pages with margins | pdf-lib + canvas |
| OCR | A **searchable PDF** — invisible word layer over the scan, languages incl. Bengali | tesseract.js |
| Watermark | Diagonal text **or an image**, angle / opacity / size, all pages or first only | pdf-lib |
| Page numbers | `Page {n} of {total}`-style labels in any corner, custom start | pdf-lib |

Each action is a plain bytes-in → bytes-out function in
`src/features/tools/actions.ts` with no DOM, so all nine are unit-tested
including the wrong-password, empty-file, junk-input and invalid-range paths.
The catalogue (`catalog.ts`) is kept separate from the panels so the landing
page can deep-link into a tool without importing pdf-lib or qpdf.

> **qpdf in the browser:** the published package's ESM shim reads
> `globalThis.exports.Module`, a handshake that only works when its UMD glue
> runs as a classic script. Under a bundler the shim found nothing and every
> qpdf-backed tool died with `createModule is not defined` — invisible to the
> Node test suite. `src/lib/pdf/qpdfModule.ts` now evaluates the glue with a
> scoped `exports`, which works in both a window and a Web Worker.

## Downloads — what format comes out

| Action | File | Why |
| --- | --- | --- |
| Editor **Export PDF** | `<name>-edited.pdf` | Annotations are drawn as vectors; AcroForm fields are real fields; redacted pages are rasterised so the text is genuinely gone. |
| Toolbox Unlock / Protect / Merge / Split (single) / Extract / Compress / Watermark / Page numbers | `.pdf` | Same bytes-in/bytes-out engines as the editor. |
| Split (several ranges, every N, odd/even) | `.zip` | One PDF per group, nothing silently dropped. |
| Editor **Images** and **Images → PDF** | `.zip` / `.pdf` | PNG pages in a ZIP; or images placed into a fresh PDF. |
| OCR (editor button and toolbox) | `<name>-ocr.pdf` / `<name>-searchable.pdf` | Original scan (with any edits, for the editor button) plus an invisible, selectable text layer. OCR never downloads TXT. |

Every editor and toolbox download is a real PDF (verified in the live suite by
checking the `%PDF-` header of the downloaded file).

## Live coverage suite

`npm run test:live` runs 114 checks against the **deployed site** — every tool,
every option, and the negative/boundary cases: zero-byte and renamed non-PDFs,
wrong/correct/cancelled passwords, all eight drawing tools, click tools, stamp
presets, image insertion, signature draw+save+place, undo/redo depth, zoom
clamps, page operations, AcroForm fill + flatten, true-redaction text removal,
unlock/protect/merge/split/extract/compress/images/watermark/page-numbers/OCR,
the offline PWA path, a **48 MB** document (opens in under a second), and the
responsive matrix.

## Architecture

```
┌───────────────────────── Browser (100% local) ─────────────────────────┐
│  React 19 + Material Design 3 UI (light/dark/system tokens)            │
│  ├─ Landing page & tool shell            (entry, <120 KB gz)           │
│  ├─ Lazy tool chunks (dynamic import)    (pdf-engine, ocr-engine, …)   │
│  │    ├─ pdf.js          rendering + text extraction                  │
│  │    ├─ pdf-lib         page ops / annotation writing                │
│  │    ├─ qpdf-wasm       AES decrypt/encrypt, compression             │
│  │    └─ tesseract.js    client-side OCR                              │
│  └─ Web Workers          heavy ops off the main thread (60fps UI)     │
│  Service worker (Workbox): app-shell precache + engine runtime cache  │
└────────────────────────────────────────────────────────────────────────┘
            │ 0 bytes uploaded                       Cloudflare Pages (static CDN)
            ▼
        Your device only
```

### Bundle discipline

- The **initial payload is gated below 120 KB gzipped** by `npm run check:bundle` (parses the
  built `index.html` for the true initial payload: entry JS + modulepreloads + CSS) —
  currently **110.8 KB** with the full landing page and the toolbox entry points.
- Heavy engines live in dedicated Rollup chunks (`src/build/chunking.ts`) and load exclusively
  through dynamic `import()` when a tool is opened.
- Material Design 3 tokens are runtime CSS variables (`src/styles/tokens.css`) mapped into
  Tailwind v4 with `@theme inline` — theme switching re-themes every component with zero
  JavaScript re-render.

### Offline PWA

- `vite-plugin-pwa` + Workbox **pre-caches the whole app shell** (HTML/CSS/JS/icons).
- A synchronous pre-paint script in `index.html` resolves the stored theme before first paint —
  no white flash in dark mode.
- Install via the in-app **Install app** button (`beforeinstallprompt`) or the browser menu;
  afterwards every tool works in Airplane Mode.

## CI/CD & deployment

`.github/workflows/ci-cd.yml` keeps `main` always shippable with zero manual steps:

- **Pull requests → `main`**: `npm run typecheck` (tsc, noEmit) → `npm run test` (Vitest) →
  `npm run build` → `npm run check:bundle` (initial payload < 120 KB gzipped) →
  `npm run test:e2e` (real Chromium). Superseded runs cancel automatically.
- **Push to `main`**: the same gate re-runs, then `dist/` deploys to Cloudflare Pages
  (project `solveran-pdf-studio`, production branch `main` → `pdf.solveran.com`) via
  `cloudflare/wrangler-action@v3`. Deploys only ever run on a fully green build.

Repository secrets:

| Secret | Status | Purpose |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | ✅ Set | Cloudflare account target (`f60ad03c…`) |
| `CLOUDFLARE_API_TOKEN` | ⏳ One-time setup | API token with **Cloudflare Pages → Edit** permission |

To activate automatic deploys, create that API token once in the Cloudflare dashboard
(**My Profile → API Tokens → Create Token → Custom: `Account / Cloudflare Pages / Edit`**,
scoped to the account), then:

```bash
gh secret set CLOUDFLARE_API_TOKEN --repo hredhayxz/solveran-pdf-studio
```

Every merge to `main` deploys to `https://pdf.solveran.com` from then on.

## Material Design 3 system

- Full M3 semantic role set (`surface`, five `surface-container` tonal steps, `on-surface`,
  `outline-variant`, `primary/secondary/tertiary/error` + containers, inverse roles) defined for
  **light and dark** themes with Google's scheme values.
- Pill-shaped primary actions, 4/8/12/16/24/28px shape scale, `currentColor` state layers,
  and M3 emphasized easing (`cubic-bezier(0.2, 0, 0, 1)`).
- **System / Light / Dark** themes with `localStorage` persistence and live OS tracking.
- Fluid layout targets: 320px phones → 2560px+ ultrawides.

## Development

```bash
npm install
npm run dev          # Vite dev server (service-worker precache engages in production builds)
npm run test         # Vitest (unit + component suites)
npm run build        # tsc -b && vite build
npm run check:bundle # enforce <120 KB gzipped initial payload
npm run test:e2e     # real Chromium against the built app (needs `npm run build` first)
npm run test:e2e:cross # the same core flows in Chromium, Firefox and WebKit
npm run test:live    # 114 checks against https://pdf.solveran.com
npm run test:all     # tests → build → bundle gate → browser + cross-browser suites
npm run icons        # regenerate PWA icons (pure-node PNG writer, no native deps)
npm run icons:material  # regenerate the icon set from Material Symbols path data
```

The browser suites need their engines once: `npx playwright install chromium firefox webkit`.

Operator runbook: [`docs/LIVE-TEST-MASTER-PROMPT.md`](docs/LIVE-TEST-MASTER-PROMPT.md)
(and [`docs/LIVE-TEST-MASTER-PROMPT.pdf`](docs/LIVE-TEST-MASTER-PROMPT.pdf), rebuilt with
`npm run master-prompt:pdf`) — the live-test loop, the full verification matrix, the known-gap
backlog, and the rules a fix session must follow.

### Project layout

```
src/
├─ build/             chunking.ts (lazy-chunk map), pwa.ts (manifest/identity)
├─ components/
│  ├─ landing/        Hero, Dropzone, FeaturesGrid, PrivacySection,
│  │                  DeveloperSection, Footer
│  ├─ motion/         Reveal.tsx (strict LazyMotion provider + reveals)
│  ├─ icons.tsx       inline Material-style icon set (zero requests)
│  ├─ InstallAppButton.tsx, ThemeToggle.tsx
├─ features/
│  ├─ editor/         workspace, canvas stage, text layer, export, store
│  └─ tools/          toolbox shell, panels, actions, catalogue
├─ lib/               theme.ts, pwa.ts, download.ts, tools.ts (catalog),
│                     pdf/ (document, page ops, security, workers),
│                     convert/ (PNG·JPEG·WebP ⇄ PDF), ocr/
└─ styles/            tokens.css (M3 system), base.css (state layers,
                      focus, safe areas)
tests/
├─ setup.ts           jsdom + matchMedia/IntersectionObserver/ResizeObserver
├─ unit/              theme, tokens contract, pre-paint guard, chunking,
│                     build/PWA config
└─ ui/                app shell, install button, hero/dropzone, features,
                      privacy, developer/footer
scripts/
├─ generate-icons.mjs        SDF-rendered PNG icon set (zero native deps)
├─ fetch-material-icons.mjs  regenerates src/components/icons.tsx from Google's SVGs
└─ check-bundle.mjs          initial-payload budget gate
e2e/
├─ run.mjs                   fixtures → vite preview → Chromium → exit code
├─ make-fixtures.mjs         deterministic PDFs, incl. an AES-256-locked one
└─ live-test.mjs             the browser checks
```

### Test coverage

461 tests across 32 suites, plus 80 browser checks, 18 cross-browser checks and 114 live checks, all green:

- **Theme controller** — persistence, system tracking, cross-tab `storage` sync, `theme-color`
  meta sync, invalid values, cycle order, subscriber semantics, corrupt-storage fallback.
- **M3 tokens contract** — every semantic color role in *both* themes; exact Google scheme
  values; `@theme inline` wiring; `.dark` custom variant.
- **Pre-paint FOUC guard** — the inline script is *executed* in jsdom (ordering, key parity,
  resolution, `colorScheme`/`theme-color` sync, fail-safe).
- **Chunking contract** — pdf engines/OCR/zip/crypto land in dedicated lazy chunks; the
  animation runtime relies on the LazyMotion split (no force-chunking).
- **Build/PWA config** — plugin registration, targets, manifest identity, icons on disk.
- **App shell / Install button / landing sections** — as described in the landing milestone.
- **Page-range grammar (36)** — full positive grammar plus every negative case from the spec
  (`0`, `-5`, `999-1000`, `abc`, `5-2`, dangling separators, absurd magnitudes), every-N
  chunking, odd/even selection.
- **Security & compression matrix (18, real qpdf WASM)** — wrong → correct password recovery,
  permanently-unlocked verification, AES-256 with permission flags, unicode/special-char and
  owner-only (empty user) passwords, no-password rejection, compress presets (low ≤ medium ≤
  high, honest size accounting, double-compression stability, junk-input typing).
- **pdf.js document service (29)** — metadata, A4/mixed-orientation/rotated page sizes,
  per-page and full-document text extraction, the complete encrypted-load flow (required /
  wrong / correct password), corrupt/truncated/fake/empty inputs, scale bounds, buffer
  non-detachment guarantee.
- **Page operations (37)** — merge (incl. encrypted input with and without password), extract
  with duplicates, all three split modes, delete/reject-all, rotation math on pre-rotated
  fixtures, duplicate/blank/reorder (permutation validation), watermark + page numbers with
  WinAnsi sanitization and rotation compensation (verified via content-stream inspection),
  ZIP roundtrip with byte equality.
- **Worker protocol (12)** — dispatch of every op incl. encrypt and odd/even splits, typed
  error payloads, unknown-op rejection (KNOWN_OPS guard), id stability, never-throw guarantee.
- **Worker client (5)** — id mapping across interleaved requests, error revival with
  name/code, dead-worker replacement after worker-level failure, termination of in-flight
  work, lazy spawn, and pending-map cleanup on synchronous post failures.
- **Editor store (12)** — document loading, the spec's add→move→rotate→duplicate→delete→
  undo-all sequence with redo replay, 22-operation history depth, rotation normalization,
  last-page guard, blank-page sources, multi-document insertion with source resolution,
  zoom clamping, page duplication with copied annotations.
- **Editor export (6+1 browser-only)** — annotation vector export with extractable text,
  rotation honored on export, blank-page sizing, real AcroForm fields with values, signature
  embedding + real Link annots, honest size accounting; redaction rasterization exercised
  in the browser at deployment verification.
- **Thumbnail rail (14)** — page numbering/order, selection, rotate/duplicate/delete flows,
  drag reorder with undo, insert-from-PDF call contract, annotation badges, drawer close.
- **Canvas stage (12)** — zoom-aware sizing, whiteout/redact/pen commit math, live-preview
  isolation, select + Delete key, click-tool defaults, zoomed pointer mapping.
- **Form fields (5 + 1 UI)** — real pdf-lib AcroForm discovery (text, checkbox, radio group,
  dropdown), fill → export → re-open value round-trip per type, flatten producing page content
  with no remaining fields, unknown names ignored, and the toolbar button/dialog flow.
- **Font matching (2)** — pdf.js generic families map to the right standard font
  (`sans-serif` never becomes serif), and an edited serif run exports with Times embedded.
- **OCR searchable layer (6)** — word boxes become extractable text at the right position on
  0° and 90° pages, page count/content preserved, empty input rejected, word counting.
- **Image watermarks (2)** — PNG embed produces an image XObject on every page; non-image
  bytes rejected.
- **Audit regressions (5)** — 180° mapping pinned against the pdf.js transform, signature reuse
  stores a data URL not a vault id, duplicate pages mint unique annotation ids, and the text
  cache is scoped per document.
- **Editor chrome (13)** — all 17 tool buttons with exact accessible names, keyboard
  shortcuts (undo/redo/export), zoom readout, inspector per-kind editing + geometry
  readout, signature dialog semantics + IndexedDB vault upload path.
- **Icon catalogue (6)** — no two buttons may share a glyph, no button may silently fall
  back to the generic glyph, every catalogue name resolves, and each entry declares a
  valid Material Symbols viewBox. Pins the "eight tools, six icons" regression.
- **Inline text editing (5)** — text runs extracted in un-rotated page space, per-source
  caching, hit-testing, and the click flow: whiteout + editable copy in one undo step,
  blank box on a miss.
- **Toolbox actions (36)** — every quick action end-to-end against real engines: unlock
  (right/wrong password, empty, junk), protect (AES-256, owner-only, no password),
  compress size accounting, merge (order, encrypted input with/without password), all
  split modes plus every invalid range from the spec, extract, images→PDF, watermark and
  page numbers verified by pdf.js text extraction.
- **Toolbox UI (9)** — catalogue rendering, panel switching, disabled-until-valid run
  buttons, invalid-range alert, a real split producing a ZIP with a working Save, and a
  wrong unlock password surfacing inline.

### Browser suite (`npm run test:e2e`)

80 checks against the built app in real Chromium: landing render, opening a 3-page PDF
(raster pixels verified), drawing pen/rectangle/text/stamp, undo/redo depth, editing
existing page text, export → re-parse with pdf-lib, page rotate/duplicate/delete, fake-PDF
handling, the theme cycle with reload persistence, redaction (the exported page loses its
extractable text while untouched pages keep theirs), unlock with a wrong then correct
password (and proof the password never reaches the console), merge, split (invalid + valid),
images→PDF, zero horizontal overflow plus a compact toolbar and a fitting page at
320/375/768/1024/1440/2560 px, **offline mode** (service worker controls the page; the shell
loads and a PDF still opens with the network off), and a **120-page document** that mounts
every page in ~3 s with the first page rastered.

`npm run test:e2e:cross` repeats the engine-sensitive core in Chromium, Firefox and WebKit:
landing render, mounting every page, canvas rasterisation, a downloadable parseable export,
and a qpdf-backed unlock — 18 checks, all three engines green.

## Privacy

- **No uploads, ever** — there is no backend to receive them.
- **No analytics, no tracking, no cookies.**
- Local preferences (theme) live in `localStorage`; nothing else leaves the device.

## License

MIT © Solveran
