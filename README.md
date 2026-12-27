# Solveran PDF Studio

[![CI/CD](https://github.com/hredhayxz/solveran-pdf-studio/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/hredhayxz/solveran-pdf-studio/actions/workflows/ci-cd.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**A fast, 100% client-side, offline-capable PDF editor and all-in-one PDF toolkit.**  
Zero uploads. Zero backend. Zero limits. Your files never leave your device.

🌐 **Live App:** [https://pdf.solveran.com](https://pdf.solveran.com)  
Built by [Md Alhaz Mondal Hredhay (`@hredhayxz`)](https://github.com/hredhayxz) · Solveran

---

## Why Solveran PDF Studio?

Most online PDF tools upload your documents to remote servers. **Solveran PDF Studio** runs entirely inside your browser using WebAssembly and HTML5 Canvas — no server to trust, no file-size quotas, no sign-ups, and full offline support once installed as a PWA.

## Features

### Visual PDF Editor
- **Inline Text Editing** — Click existing text on a page to replace it while matching its size, standard font family, and color, or add fresh text boxes anywhere.
- **Annotations & Drawing** — Freehand pen, highlighter, rectangle, ellipse, arrow, line, whiteout, and sticky comments with customizable color, stroke width, font size, and opacity.
- **True Redaction** — Permanently black out sensitive content by rasterizing the page so the underlying text is completely removed from the exported PDF.
- **Signatures & Stamps** — Draw, type, or upload reusable signatures (saved locally in IndexedDB), plus `APPROVED`, `CONFIDENTIAL`, `DRAFT`, `FINAL`, and date stamps.
- **Images & Links** — Insert PNG, JPEG, or WebP images and add clickable hyperlinks.
- **AcroForm Support** — Detect, fill, and flatten existing PDF form fields, or add new text fields, checkboxes, radio groups, and dropdowns.
- **Page Management** — Drag-and-drop reordering, rotate, duplicate, delete, insert blank pages, and merge pages from another PDF.
- **Full History & Shortcuts** — Multi-step undo/redo, 25%–400% zoom with auto fit-width, and keyboard shortcuts (`Ctrl/⌘+O`, `Ctrl/⌘+Z`, `Ctrl/⌘+Shift+Z`, `Ctrl/⌘+S`, `Esc`, `Delete`).

### Quick Toolbox
Use standalone tools directly without opening the full editor:

| Tool | Description |
| --- | --- |
| **Unlock PDF** | Remove an open password and download an unlocked copy |
| **Protect PDF** | Encrypt with AES-256 and configure print, copy, and modify permissions |
| **Merge PDFs** | Combine multiple PDFs in custom order (supports per-file passwords) |
| **Split PDF** | Split by custom ranges, every N pages, or odd/even pages into a ZIP |
| **Extract Pages** | Save selected pages in any order as a new PDF |
| **Compress PDF** | Shrink file size with Low, Medium, and High presets |
| **Images → PDF** | Convert PNG, JPEG, or WebP images to PDF with A4, Letter, or Fit layouts |
| **PDF → Images** | Export pages to PNG or JPEG at 72, 144, or 216 DPI in a ZIP |
| **Watermark** | Add diagonal text or image watermarks (PNG, JPEG, WebP) |
| **Page Numbers** | Stamp customizable page numbering in any corner |
| **OCR** | Turn scanned PDFs into searchable PDFs using client-side Tesseract.js |

### Privacy & Experience
- **100% On-Device Processing** — All parsing, editing, encryption, compression, conversion, and OCR execute locally in the browser.
- **Offline PWA** — Install it on desktop or mobile and use it without an internet connection.
- **Responsive Design** — Works smoothly from 320px phones to ultrawide displays with Light, Dark, and System themes.

---

## Tech Stack

- **UI:** React 19, TypeScript, Tailwind CSS v4, Material Design 3 tokens, Framer Motion
- **PDF & Crypto:** `pdf.js`, `pdf-lib`, `@jspawn/qpdf-wasm` (WebAssembly)
- **Conversion & OCR:** HTML5 Canvas, `jszip`, `tesseract.js`
- **Build & PWA:** Vite 7, `vite-plugin-pwa` (Workbox)
- **Testing:** Vitest, Testing Library, Playwright

---

## Local Development

### Prerequisites
- Node.js 20+ (Node 22 recommended)
- npm

### Getting Started

```bash
git clone https://github.com/hredhayxz/solveran-pdf-studio.git
cd solveran-pdf-studio
npm ci
npm run dev
```

Open `http://localhost:5173` in your browser.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the local development server |
| `npm run build` | Type-check and build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run typecheck` | Run TypeScript type checking |
| `npm run test` | Run unit, UI, and regression tests with Vitest |
| `npm run check:bundle` | Verify the initial gzipped payload stays within budget |
| `npm run test:e2e` | Run end-to-end browser tests with Playwright |

---

## Privacy

- **Zero uploads:** Your PDFs and images are never sent to any server.
- **Zero tracking:** No analytics, cookies, or telemetry.
- **Local storage only:** Saved signatures and theme preferences stay strictly inside your browser.

---

## Contributing

Contributions, bug reports, and feature suggestions are welcome! Feel free to open an issue or submit a pull request.

## License

Released under the [MIT License](LICENSE).  
© Solveran · Built by [Md Alhaz Mondal Hredhay (`@hredhayxz`)](https://github.com/hredhayxz)
