/**
 * Generates visually polished, broadcast-grade PDF & PNG fixtures inside
 * video/fixtures/ so every screen recording demonstrates real, crisp documents
 * and realistic file-size / OCR / encryption outcomes.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { PDFDocument, PDFName, StandardFonts, rgb } from 'pdf-lib';

const here = dirname(fileURLToPath(import.meta.url));
const videoRoot = dirname(here);
const repoRoot = dirname(videoRoot);
const outDir = join(videoRoot, 'fixtures');
mkdirSync(outDir, { recursive: true });

const A4 = [595.28, 841.89];

/**
 * 1. Render two crisp PNG graphics via headless Chromium (for Images -> PDF and Bengali OCR scan).
 */
async function buildVisualPngs() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 1200 }, deviceScaleFactor: 1 });

  // PNG 1: Clean Bengali + English scanned official notice for Bengali OCR demo
  await page.setContent(`
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          body {
            margin: 0;
            padding: 64px;
            background: #ffffff;
            color: #1a1c1e;
            font-family: "Kohinoor Bangla", "Kalpurush", sans-serif;
          }
          .border {
            border: 3px solid #0b57d0;
            border-radius: 16px;
            padding: 48px;
          }
          .tag {
            display: inline-block;
            background: #d3e3fd;
            color: #041e49;
            padding: 6px 16px;
            border-radius: 999px;
            font-weight: 700;
            font-size: 18px;
            margin-bottom: 20px;
          }
          h1 {
            font-size: 40px;
            color: #0b57d0;
            margin: 0 0 18px 0;
            line-height: 1.3;
          }
          p {
            font-size: 24px;
            line-height: 1.7;
            margin: 0 0 18px 0;
          }
          .meta {
            margin-top: 32px;
            padding-top: 20px;
            border-top: 1px solid #dadce0;
            font-size: 20px;
            color: #444746;
          }
        </style>
      </head>
      <body>
        <div class="border">
          <div class="tag">অফিশিয়াল বিজ্ঞপ্তি • SCANNED DOCUMENT</div>
          <h1>বাংলা ডিজিটাল ডকুমেন্ট রূপান্তর পরীক্ষা</h1>
          <p>এই স্ক্যান করা পিডিএফ ফাইলটি সরাসরি ব্রাউজারের ভেতরে ওসিআর প্রযুক্তির মাধ্যমে সার্চেবল টেক্সটে রূপান্তরিত হচ্ছে।</p>
          <p>আপনার কোনো ফাইল কখনোই বাহ্যিক সার্ভারে আপলোড হয় না। শতভাগ গোপনীয়তা বজায় থাকে।</p>
          <div class="meta">Solveran PDF Studio • Client-Side Bengali OCR Engine • 2026</div>
        </div>
      </body>
    </html>
  `);
  const scanPngPath = join(outDir, 'bangla-notice-scan.png');
  await page.screenshot({ path: scanPngPath, clip: { x: 0, y: 0, width: 900, height: 760 } });

  // PNG 2: Clean SaaS Architecture Infographic Card (for Images -> PDF)
  await page.setContent(`
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          body {
            margin: 0;
            padding: 48px;
            background: linear-gradient(135deg, #f8fafd 0%, #e8f0fe 100%);
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            color: #041e49;
          }
          .card {
            background: #ffffff;
            border-radius: 24px;
            padding: 44px;
            border: 2px solid #c2e7ff;
            box-shadow: 0 16px 40px rgba(11, 87, 208, 0.08);
          }
          h2 { font-size: 34px; margin: 0 0 12px; color: #0b57d0; }
          p { font-size: 20px; color: #444746; margin: 0 0 28px; }
          .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }
          .kpi { background: #f0f4f9; border-radius: 16px; padding: 22px; }
          .kpi strong { display: block; font-size: 32px; color: #0b57d0; }
          .kpi span { font-size: 15px; color: #444746; }
        </style>
      </head>
      <body>
        <div class="card">
          <h2>Q4 Architecture & Security Summary</h2>
          <p>Zero-upload client-side document processing metrics</p>
          <div class="grid">
            <div class="kpi"><strong>0 Bytes</strong><span>Uploaded to external cloud</span></div>
            <div class="kpi"><strong>AES-256</strong><span>Local WASM encryption</span></div>
            <div class="kpi"><strong>100%</strong><span>Offline PWA readiness</span></div>
          </div>
        </div>
      </body>
    </html>
  `);
  const cardPngPath = join(outDir, 'architecture-card.png');
  await page.screenshot({ path: cardPngPath, clip: { x: 0, y: 0, width: 900, height: 520 } });

  await browser.close();
  return { scanPngPath, cardPngPath };
}

/**
 * 2. Build polished 3-page corporate proposal PDF with:
 *    - Clean vector header, KPI boxes, bar chart
 *    - Editable headline at top ("Quarterly Strategy Proposal")
 *    - Clearly marked confidential row for True Redaction
 *    - Signature & Stamp boxes
 *    - Interactive AcroForm fields (`client_name`, `project_code`)
 */
async function buildProposalPdf() {
  const doc = await PDFDocument.create();
  doc.setTitle('Solveran Enterprise Proposal 2026');
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);

  // PAGE 1
  const p1 = doc.addPage(A4);
  // Subtle top accent bar
  p1.drawRectangle({ x: 0, y: 826, width: 595.28, height: 16, color: rgb(0.043, 0.341, 0.816) });

  // Editable headline at (56, 768) -> fx ~0.28, fy ~0.085
  p1.drawText('Quarterly Strategy Report', {
    x: 56,
    y: 768,
    size: 26,
    font: bold,
    color: rgb(0.043, 0.341, 0.816),
  });
  p1.drawText('Prepared for Executive Review  |  Document ID: SLV-2026-Q4', {
    x: 56,
    y: 742,
    size: 11,
    font: regular,
    color: rgb(0.32, 0.35, 0.38),
  });

  // Divider
  p1.drawRectangle({ x: 56, y: 726, width: 483, height: 1.2, color: rgb(0.84, 0.87, 0.92) });

  // Intro paragraphs (great for Highlighter & Shapes)
  p1.drawText('1. Executive Summary & Key Milestones', {
    x: 56,
    y: 696,
    size: 14,
    font: bold,
    color: rgb(0.08, 0.12, 0.2),
  });
  p1.drawText(
    'All enterprise workflows migrated to local WebAssembly processing with zero server latency.',
    { x: 56, y: 672, size: 11.5, font: regular, color: rgb(0.15, 0.17, 0.2) },
  );
  p1.drawText(
    'Annual infrastructure cost dropped by 42% while achieving strict zero-upload data compliance.',
    { x: 56, y: 652, size: 11.5, font: regular, color: rgb(0.15, 0.17, 0.2) },
  );

  // 3 KPI Cards
  const kpis = [
    { label: 'NET SAVINGS', val: '$148,500', x: 56 },
    { label: 'THROUGHPUT', val: '60 FPS Local', x: 224 },
    { label: 'SECURITY TIER', val: 'AES-256 GCM', x: 392 },
  ];
  for (const k of kpis) {
    p1.drawRectangle({
      x: k.x,
      y: 572,
      width: 147,
      height: 58,
      color: rgb(0.94, 0.965, 0.995),
      borderColor: rgb(0.78, 0.86, 0.98),
      borderWidth: 1,
    });
    p1.drawText(k.label, { x: k.x + 14, y: 610, size: 9, font: bold, color: rgb(0.28, 0.35, 0.45) });
    p1.drawText(k.val, { x: k.x + 14, y: 586, size: 16, font: bold, color: rgb(0.043, 0.341, 0.816) });
  }

  // Mini visual bar chart section
  p1.drawText('2. Quarterly Performance Breakdown', {
    x: 56,
    y: 538,
    size: 14,
    font: bold,
    color: rgb(0.08, 0.12, 0.2),
  });
  const bars = [
    { q: 'Q1', h: 42, c: rgb(0.66, 0.78, 0.98) },
    { q: 'Q2', h: 64, c: rgb(0.45, 0.65, 0.98) },
    { q: 'Q3', h: 86, c: rgb(0.22, 0.49, 0.95) },
    { q: 'Q4', h: 112, c: rgb(0.043, 0.341, 0.816) },
  ];
  bars.forEach((b, idx) => {
    const bx = 76 + idx * 78;
    p1.drawRectangle({ x: bx, y: 400, width: 46, height: b.h, color: b.c });
    p1.drawText(b.q, { x: bx + 15, y: 384, size: 10, font: bold, color: rgb(0.25, 0.28, 0.32) });
  });

  // Confidential Callout Box (Target for True Redaction! y: 300..352 => fy ~ 0.58..0.64)
  p1.drawRectangle({
    x: 56,
    y: 302,
    width: 483,
    height: 54,
    color: rgb(0.99, 0.94, 0.94),
    borderColor: rgb(0.88, 0.45, 0.45),
    borderWidth: 1.2,
  });
  p1.drawText('CONFIDENTIAL WIRE & TAX CREDENTIAL (REDACT BEFORE PUBLIC RELEASE)', {
    x: 70,
    y: 336,
    size: 9.5,
    font: bold,
    color: rgb(0.7, 0.14, 0.12),
  });
  p1.drawText('Account: AC-9948-7721-BD  |   Escrow Key: SECRET-8841-X9', {
    x: 70,
    y: 314,
    size: 13,
    font: bold,
    color: rgb(0.18, 0.08, 0.08),
  });

  // Interactive Form Fields section (y: 205..278)
  p1.drawText('3. Client Sign-Off Details (Interactive Form)', {
    x: 56,
    y: 270,
    size: 13,
    font: bold,
    color: rgb(0.08, 0.12, 0.2),
  });
  p1.drawText('Client Organization:', { x: 56, y: 242, size: 11, font: regular, color: rgb(0.2, 0.22, 0.25) });
  p1.drawText('Approval Reference:', { x: 320, y: 242, size: 11, font: regular, color: rgb(0.2, 0.22, 0.25) });

  const form = doc.getForm();
  const clientField = form.createTextField('company');
  clientField.setText('');
  clientField.addToPage(p1, { x: 56, y: 212, width: 235, height: 24 });

  const refField = form.createTextField('reference');
  refField.setText('REF-2026-BD');
  refField.addToPage(p1, { x: 320, y: 212, width: 219, height: 24 });
  form.updateFieldAppearances(regular);

  // Signature & Stamp Zone at bottom (y: 72..180 => fy ~ 0.78..0.90)
  p1.drawRectangle({
    x: 56,
    y: 78,
    width: 235,
    height: 102,
    color: rgb(0.98, 0.99, 1),
    borderColor: rgb(0.75, 0.8, 0.88),
    borderWidth: 1,
  });
  p1.drawText('AUTHORIZED SIGNATURE', {
    x: 72,
    y: 160,
    size: 9.5,
    font: bold,
    color: rgb(0.35, 0.4, 0.48),
  });
  p1.drawRectangle({ x: 72, y: 98, width: 200, height: 0.8, color: rgb(0.7, 0.75, 0.82) });

  p1.drawRectangle({
    x: 308,
    y: 78,
    width: 231,
    height: 102,
    color: rgb(0.98, 0.99, 1),
    borderColor: rgb(0.75, 0.8, 0.88),
    borderWidth: 1,
  });
  p1.drawText('OFFICIAL VERIFICATION STAMP', {
    x: 324,
    y: 160,
    size: 9.5,
    font: bold,
    color: rgb(0.35, 0.4, 0.48),
  });

  // PAGE 2 & PAGE 3
  for (const [num, heading] of [
    [2, 'Technical Architecture & Security Compliance'],
    [3, 'Implementation Schedule & Deliverables'],
  ]) {
    const p = doc.addPage(A4);
    p.drawRectangle({ x: 0, y: 826, width: 595.28, height: 16, color: rgb(0.043, 0.341, 0.816) });
    p.drawText(`Page ${num} — ${heading}`, {
      x: 56,
      y: 770,
      size: 20,
      font: bold,
      color: rgb(0.043, 0.341, 0.816),
    });
    for (let row = 0; row < 8; row++) {
      p.drawRectangle({
        x: 56,
        y: 690 - row * 68,
        width: 483,
        height: 48,
        color: row % 2 === 0 ? rgb(0.95, 0.97, 0.995) : rgb(0.98, 0.985, 0.995),
      });
      p.drawText(`Deliverable Workstream 0${row + 1} — Verified Local Browser Execution`, {
        x: 72,
        y: 710 - row * 68,
        size: 11.5,
        font: bold,
        color: rgb(0.12, 0.16, 0.24),
      });
    }
  }

  const bytes = await doc.save();
  const path = join(outDir, 'demo-proposal.pdf');
  writeFileSync(path, bytes);
  return { path, bytes };
}

/**
 * 3. Build 2-page Annex PDF for Merge demo.
 */
async function buildAnnexPdf() {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let i = 1; i <= 2; i++) {
    const p = doc.addPage(A4);
    p.drawText(`Financial Appendix — Sheet ${i}`, {
      x: 56,
      y: 770,
      size: 22,
      font: bold,
      color: rgb(0.043, 0.341, 0.816),
    });
    p.drawRectangle({ x: 56, y: 540, width: 483, height: 180, color: rgb(0.93, 0.96, 0.99) });
  }
  const bytes = await doc.save();
  const path = join(outDir, 'demo-appendix.pdf');
  writeFileSync(path, bytes);
  return { path, bytes };
}

/**
 * 4. Build an uncompressed multi-page PDF (`useObjectStreams: false` + raw uncompressed streams)
 *    so Compress PDF shows a genuine, dramatic size reduction (e.g. ~480 KB -> ~42 KB)!
 */
async function buildCompressiblePdf() {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);

  for (let pIdx = 1; pIdx <= 8; pIdx++) {
    const p = doc.addPage(A4);
    p.drawText(`Annual Audit Ledger — Section ${pIdx} of 8`, {
      x: 50,
      y: 780,
      size: 20,
      font: bold,
      color: rgb(0.043, 0.341, 0.816),
    });
    for (let line = 0; line < 34; line++) {
      p.drawText(
        `Row ${String(line + 1).padStart(2, '0')}  |   Local WebAssembly Stream Verification  |  Status: PASS  |  Batch #2026-${pIdx}`,
        { x: 50, y: 740 - line * 19, size: 9.5, font: regular, color: rgb(0.18, 0.2, 0.24) },
      );
    }
  }

  // Attach an uncompressed metadata/audit stream object so qpdf deflate + object-streams achieves ~85% compression
  const verboseAuditText = Array.from(
    { length: 4200 },
    (_, i) => `AUDIT-LOG-ENTRY-${String(i).padStart(5, '0')}: Solveran PDF Studio local stream optimization record.\n`,
  ).join('');
  const rawStream = doc.context.flateStream
    ? doc.context.stream(verboseAuditText)
    : doc.context.stream(verboseAuditText);
  const streamRef = doc.context.register(rawStream);
  doc.catalog.set(PDFName.of('SolveranAuditLog'), streamRef);

  const bytes = await doc.save({ useObjectStreams: false });
  const path = join(outDir, 'annual-audit-uncompressed.pdf');
  writeFileSync(path, bytes);
  return { path, bytes };
}

/**
 * 5. Build 1-page Bengali Scanned PDF (embeds bangla-notice-scan.png as a pure raster scan with no text layer)
 *    so the Bengali OCR tool genuinely recognizes Bengali script from pixels!
 */
async function buildBanglaScanPdf(scanPngPath) {
  const doc = await PDFDocument.create();
  const pngBytes = readFileSync(scanPngPath);
  const img = await doc.embedPng(pngBytes);
  const p = doc.addPage(A4);
  const w = 515;
  const h = (img.height / img.width) * w;
  p.drawImage(img, { x: 40, y: 841.89 - h - 50, width: w, height: h });
  const bytes = await doc.save();
  const path = join(outDir, 'bangla-scanned-notice.pdf');
  writeFileSync(path, bytes);
  return { path, bytes };
}

/**
 * 6. Encrypt proposal PDF with AES-256 via @jspawn/qpdf-wasm.
 */
async function encryptPdf(bytes, userPassword) {
  const init = (await import('@jspawn/qpdf-wasm/qpdf.mjs')).default;
  const wasmBinary = readFileSync(join(repoRoot, 'node_modules/@jspawn/qpdf-wasm/qpdf.wasm'));
  const module = await init({
    noInitialRun: true,
    print: () => {},
    printErr: () => {},
    instantiateWasm: (imports, success) =>
      WebAssembly.instantiate(
        wasmBinary.buffer.slice(wasmBinary.byteOffset, wasmBinary.byteOffset + wasmBinary.byteLength),
        imports,
      ).then((res) => success(res.instance)),
  });
  module.FS.writeFile('/in.pdf', bytes);
  module.callMain([
    '--encrypt',
    userPassword,
    'owner-solveran-2026',
    '256',
    '--print=full',
    '--extract=y',
    '--modify=all',
    '--',
    '/in.pdf',
    '/out.pdf',
  ]);
  const encrypted = module.FS.readFile('/out.pdf');
  const path = join(outDir, 'confidential-contract-locked.pdf');
  writeFileSync(path, encrypted);
  return { path, bytes: encrypted };
}

const { scanPngPath, cardPngPath } = await buildVisualPngs();
const proposal = await buildProposalPdf();
const annex = await buildAnnexPdf();
const compressible = await buildCompressiblePdf();
const banglaScan = await buildBanglaScanPdf(scanPngPath);
const locked = await encryptPdf(proposal.bytes, 'solveran-2026');

for (const [label, p] of [
  ['demo-proposal.pdf', proposal.path],
  ['demo-appendix.pdf', annex.path],
  ['annual-audit-uncompressed.pdf', compressible.path],
  ['bangla-scanned-notice.pdf', banglaScan.path],
  ['confidential-contract-locked.pdf', locked.path],
  ['bangla-notice-scan.png', scanPngPath],
  ['architecture-card.png', cardPngPath],
]) {
  console.log(`${label.padEnd(36)} ${readFileSync(p).length.toLocaleString()} bytes`);
}
