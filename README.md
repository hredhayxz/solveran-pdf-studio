# Solveran PDF Studio

[![CI/CD](https://github.com/hredhayxz/solveran-pdf-studio/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/hredhayxz/solveran-pdf-studio/actions/workflows/ci-cd.yml)

**A blazing-fast, 100% client-side, offline-capable PWA PDF editor and all-in-one PDF utility suite.**
Zero uploads. Zero backend. Zero limits. Your files never leave your device.

🌐 **Live at [`https://pdf.solveran.com`](https://pdf.solveran.com)** (production alias active at
[`https://solveran-pdf-studio.pages.dev`](https://solveran-pdf-studio.pages.dev) while the custom
domain finishes provisioning) — installable as an app, fully usable offline.

Built by [Md Alhaz Mondal Hredhay (`@hredhayxz`)](https://github.com/hredhayxz) · [Solveran](https://solveran.com)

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
| Animated M3 landing page (hero dropzone, features, privacy, developer profile) | `feat/landing-privacy-developer` | ⏳ Next |
| PDF core engine + Web Workers (unlock/encrypt AES-256, merge/split/compress) | `feat/pdf-core-password-engine` | Planned |
| Interactive visual editor (thumbnails, text edit, annotations, signatures, redaction, forms) | `feat/interactive-pdf-editor` | Planned |
| Conversions + client-side OCR + keyboard shortcuts + E2E regression | `feat/conversions-ocr-cloudflare` | Planned |
| `pdf.solveran.com` custom domain verification | — | Final step |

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
  built `index.html` for the true initial payload: entry JS + modulepreloads + CSS).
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
  `npm run build` → `npm run check:bundle` (initial payload < 120 KB gzipped). Superseded
  runs cancel automatically.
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
npm run icons        # regenerate PWA icons (pure-node PNG writer, no native deps)
```

### Project layout

```
src/
├─ build/         chunking.ts (lazy-chunk map), pwa.ts (manifest/identity)
├─ components/    M3 UI primitives (ThemeToggle, InstallAppButton, …)
├─ lib/           theme.ts (system/light/dark store), pwa.ts (install hook)
└─ styles/        tokens.css (M3 system), base.css (state layers, focus)
tests/
├─ setup.ts       jsdom + controllable matchMedia mock
├─ unit/          theme controller, tokens contract, pre-paint guard,
│                 chunking contract, build/PWA config
└─ ui/            app shell + install-button interaction tests
scripts/
├─ generate-icons.mjs  SDF-rendered PNG icon set (zero native deps)
└─ check-bundle.mjs    initial-payload budget gate
```

### Test coverage (this milestone)

94 tests across 7 suites, all green:

- **Theme controller** — preference persistence, system-tracking live updates, invalid-value
  no-ops, cycle order, subscriber semantics, corrupt-storage fallback, cross-tab `storage`
  sync, and mobile browser-chrome (`theme-color` meta) tracking.
- **M3 tokens contract** — every semantic color role present in *both* themes; spec's exact
  Google scheme values; `@theme inline` wiring; `.dark` custom variant.
- **Pre-paint FOUC guard** — the inline script is *executed* in jsdom: ordering before the
  module script, storage-key parity with the controller, dark/light/system resolution,
  `colorScheme` + `theme-color` sync, fail-safe when storage throws.
- **Chunking contract** — pdf.js/pdf-lib/tesseract/jszip/framer-motion/qpdf land in dedicated
  lazy chunks; React runtime separation; first-party code stays in the entry.
- **Build/PWA config** — plugin registration, ES2022 target, single-CSS policy, manual-chunk
  wiring, manifest identity, and every declared icon verified as a real, dimension-correct
  PNG on disk.
- **App shell** — header/footer/main semantics, trust pills, theme-toggle click cycle with
  exact accessible-label pins, persistence across reloads.
- **Install button** — disabled → enabled via `beforeinstallprompt`, native infobar
  suppression (`preventDefault`), platform `prompt()` call, accepted → installed state with
  focus moved to a pre-mounted live region, dismissal recovery (consumed event → quiet
  state), rejecting-dialog resilience, and prior-session install recognition.

## Privacy

- **No uploads, ever** — there is no backend to receive them.
- **No analytics, no tracking, no cookies.**
- Local preferences (theme) live in `localStorage`; nothing else leaves the device.

## License

MIT © Solveran
