# Solveran PDF Studio — Bangla Explainer Video Quality Assurance Report

**Project:** Solveran PDF Studio (`https://pdf.solveran.com/`)  
**Final Master MP4:** `video/out/solveran-pdf-studio-bangla-explainer.mp4`  
**Final Standalone Subtitles:** `video/out/solveran-pdf-studio-bangla-explainer.srt`  
**QA Verification Script:** `video/scripts/verify-qa.py`  
**QA Metrics Dump:** `video/out/qa-metrics.json`  
**QA Status:** **PASSED (13 / 13 Automated Technical Checks + Full 00:00–01:50.90 Visual & Audio Playback Audit)**

---

## 1. Master Deliverable FFprobe Specifications

| Specification | Target Requirement | Verified Measured Value | Status |
| --- | --- | --- | --- |
| **Output Path** | `video/out/solveran-pdf-studio-bangla-explainer.mp4` | `video/out/solveran-pdf-studio-bangla-explainer.mp4` | **PASS** |
| **Duration** | `≤ 120.0s` (prefer `~110–115s`) | **`118.93s`** (`3568` frames) | **PASS** |
| **Resolution** | `1920 × 1080` (`16:9`) | **`1920 × 1080`** (`16:9`) | **PASS** |
| **Frame Rate** | Constant `30 FPS` | **`30/1` (`r_frame_rate` & `avg_frame_rate`)** | **PASS** |
| **Video Codec** | `H.264` | **`h264` (`High` profile)** | **PASS** |
| **Pixel Format** | `yuv420p` | **`yuv420p`** (`tv` broadcast range) | **PASS** |
| **Audio Codec** | `AAC` | **`aac` (`LC` profile, `192 kbps`)** | **PASS** |
| **Audio Sample Rate** | `48 kHz` Stereo | **`48000 Hz`, `2 channels` (`stereo`)** | **PASS** |
| **Fast-Start Atom** | `+faststart` (`moov` before `mdat`) | **`ftyp@0 → moov@32 → free@122263 → mdat@122271`** | **PASS** |
| **Integrated Loudness** | `~ -14.0 LUFS` | **`-14.09 LUFS`** (Two-pass EBU R128 linear normalization) | **PASS** |
| **True Peak** | `≤ -1.5 dBTP` (no clipping) | **`-1.45 dBTP`** (zero clipping) | **PASS** |
| **Accidental Silent Gaps** | None (`< 3.0s`) | **`0` silent gaps detected** | **PASS** |
| **File Size** | Non-empty master MP4 | **`39.68 MB`** (`40,014,918` bytes) | **PASS** |

---

## 2. Bangladeshi Bengali Narration & Subtitle Verification

- **Neural Voice Used:** Microsoft Edge Neural TTS **`bn-BD-PradeepNeural (male)`** (`+15%` conversational pacing, studio vocal EQ), native Bangladeshi Bengali (`bn-BD`).
- **Measured Narration Duration:** `117.03s` across `7` scene WAV masters (`48 kHz`, `16-bit PCM stereo`) + `1.90s` graceful outro hold = `118.93s`.
- **Pronunciation QA Pass:** Full end-to-end audio playback verified natural Bangladeshi pronunciation across all `23` clauses, including iterative refinement of mixed technical terms (`WebAssembly`, `Browser`, `Approved`, `কনফিডেনশিয়াল`, `AES-256`, `OCR`, `Offline PWA`, and `pdf.solveran.com`).
- **Burned-In & SRT Subtitles:**
  - Bundled macOS Bengali fonts **`Kohinoor Bangla`** (`KohinoorBangla.ttc`) and **`Kalpurush`** (`kalpurush.ttf`) preloaded deterministically via `delayRender()` in `video/src/fonts.ts`.
  - All `23` cues verified for proper Bengali Unicode conjunct shaping (`চুক্তিপত্র`, `প্রযুক্তিতে`, `ভিজ্যুয়াল`, `স্ট্যাম্প`, `স্থায়ীভাবে`, `ফ্ল্যাটেন`, `শক্তিশালী`, `ক্লায়েন্ট-সাইড`, `সার্চেবল`, `তাৎক্ষণিক`, `সম্পূর্ণ`), maximum `2` lines per cue, zero edge clipping, high-contrast glass pill (`rgba(6, 13, 28, 0.90)`), and exact synchronization in both burned-in frames and `video/out/solveran-pdf-studio-bangla-explainer.srt`.

---

## 3. Real Playwright 1080p Screen Recording Verification

All recordings were captured fresh against the current production build (`027cc50`) at `1920×1080` with an injected blue vector cursor and click-ripple indicator, transcoded to constant `30 FPS` `H.264` (`yuv420p`), and verified via `ffprobe` (none of the outdated December 10 `1440×900` `.webm` files were used):

| Clip File | Spec | Duration | Verified Live Product Features Recorded |
| --- | --- | --- | --- |
| `clip-01-landing-open.mp4` | `1920×1080` 30fps `h264` | `7.33s` | Landing page hero, trust pills, drag-and-drop PDF opening into visual editor |
| `clip-02-inline-edit.mp4` | `1920×1080` 30fps `h264` | `14.97s` | Existing PDF headline inline edit (`Quarterly Strategy — APPROVED 2026`), yellow highlighter, blue rectangle, red arrow |
| `clip-03-signature-stamp.mp4` | `1920×1080` 30fps `h264` | `12.40s` | Calligraphic signature drawing on pad, browser vault save, 1-click placement, green `APPROVED` official stamp |
| `clip-04-redact-forms.mp4` | `1920×1080` 30fps `h264` | `10.87s` | True PDF redaction over confidential account & escrow key + AcroForm filling (`Solveran Digital Ltd.`) & flatten option |
| `clip-05-toolbox-security-org.mp4` | `1920×1080` 30fps `h264` | `12.00s` | Toolbox navigation, AES-256 `Unlock PDF`, AES-256 `Protect PDF`, multi-file `Merge PDFs`, custom-range `Split PDF` |
| `clip-06-toolbox-compress-ocr.mp4` | `1920×1080` 30fps `h264` | `11.77s` | `Compress PDF` (`332.5 KB → 20.0 KB`, `94% smaller`), `PDF → Images`, `Images → PDF`, and client-side **`Bengali` OCR** (`49 words added as an invisible text layer`) |
| `clip-07-darkmode-export.mp4` | `1920×1080` 30fps `h264` | `9.60s` | Material 3 Light → Dark Mode toggle, `100% Offline PWA` badge, Dark Mode editor stamp & instant `Export PDF` download |

---

## 4. Scene-by-Scene Visual & Audio Inspection Summary

| Scene | Timecode | Duration | Visual & Sync Verification |
| --- | --- | --- | --- |
| **Scene 01 — Hook & Brand Intro** | `00:00.00 – 00:12.43` | `12.43s` | Risky cloud-upload warning diagram + `STOP UPLOADS` shield transitions cleanly at `00:06.3` into animated `Solveran PDF Studio` brand mark + live landing preview. |
| **Scene 02 — Zero Upload Architecture** | `00:12.43 – 00:24.27` | `11.83s` | 3-node M3 diagram (`আপনার ডিভাইস → আপনার Browser ও WASM → ✕ ক্লাউড সার্ভার`) animates local data pulses and red diagonal cloud strike-through. |
| **Scene 03 — Inline PDF Editing** | `00:24.27 – 00:43.57` | `19.30s` | Real drag-and-drop open + zoomed callouts on inline text edit, highlighter, rectangle, and arrow annotations. |
| **Scene 04 — Signature & Stamps** | `00:43.57 – 00:57.73` | `14.17s` | Live signature pad drawing, saving, 1-click placement, and green `APPROVED` official stamp placement. |
| **Scene 05 — True Redaction & Forms** | `00:57.73 – 01:11.40` | `13.67s` | Real redaction drag triggers `TRUE REDACTION VERIFIED` callout card (`01:02–01:06`) with zero overlap, followed by AcroForm fill & flatten. |
| **Scene 06 — 11-Tool Quick Toolbox** | `01:11.40 – 01:33.30` | `21.90s` | Synced left Bento pillar tracker + live recordings of AES-256 lock/unlock, merge/split, `94%` compression savings, `PDF ⇄ Images`, and `Bengali` OCR (`49` words). |
| **Scene 07 — Dark Mode, PWA & Outro** | `01:33.30 – 01:50.90` | `17.60s` | Dark mode switch, Offline PWA highlight, instant `Export PDF`, and animated `https://pdf.solveran.com/` (`100% Free | Offline PWA | Zero Uploads`) outro card. |

---

## 5. Non-Negotiable Repository Safety Verification

- **Git HEAD:** Unchanged at `027cc50` on `main`.
- **Modified Existing Application Files:** **`0`** (`git status --short` shows only untracked `?? video/`).
- **Existing Application Tests (`npm run test -- --run`):** **`32/32` suites passed (`473` passed, `1` browser-only skipped)**.
- **Initial Bundle Budget (`npm run check:bundle`):** **`114,762 B` gzipped / `122,880 B` budget (`OK`)**.
