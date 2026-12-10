#!/usr/bin/env node
/**
 * Generates the PWA icon set (public/icons/*.png) with zero native
 * dependencies: a minimal PNG encoder (zlib + CRC32) plus 4x supersampled
 * signed-distance-field drawing for crisp anti-aliased shapes.
 *
 *   icon-192.png / icon-512.png          "any" purpose, rounded-square badge
 *   icon-maskable-512.png                full-bleed with 32% safe zone
 *
 * Usage: npm run icons
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'public', 'icons');

/* ---------------- PNG encoding ---------------- */

const CRC_TABLE = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(size, pixels /* RGBA, row-major */) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------------- Drawing ---------------- */

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Distance to a rounded-rect boundary; negative inside. */
function sdRoundRect(x, y, cx, cy, hw, hh, r) {
  const qx = Math.abs(x - cx) - (hw - r);
  const qy = Math.abs(y - cy) - (hh - r);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

// Palette matches src/components/Logo.tsx exactly.
const BG_START = hexToRgb('#0b57d0');
const BG_END = hexToRgb('#4c8dff');
const PAGE = hexToRgb('#ffffff');
const FOLD = hexToRgb('#aecbfa');
const STROKE = hexToRgb('#0b57d0');
const FAINT = [194, 205, 223]; // stroke at 25% over white

/** Diagonal gradient across the badge. */
function bgAt(x, y) {
  const t = Math.min(1, Math.max(0, (x / 512 + y / 512) / 2));
  return [
    Math.round(BG_START[0] + (BG_END[0] - BG_START[0]) * t),
    Math.round(BG_START[1] + (BG_END[1] - BG_START[1]) * t),
    Math.round(BG_START[2] + (BG_END[2] - BG_START[2]) * t),
  ];
}

/** Signature curve across the page: two soft humps, as in the SVG mark. */
function signatureY(x) {
  return 258 + 34 * Math.sin(((x - 198) / 144) * Math.PI * 2);
}

/**
 * Render the mark at `size` px. When `maskable`, the background is full-bleed
 * and all content scales into the center ~66% safe zone.
 */
function render(size, maskable) {
  const pixels = Buffer.alloc(size * size * 4);
  const s = size / 512; // design space is 512 units
  const zoom = maskable ? 0.62 : 1;
  const tf = (x, y) => [256 + (x - 256) * zoom, 256 + (y - 256) * zoom];

  const samples = 4; // 4x4 supersampling for smooth edges
  const corner = maskable ? 0 : 96;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const wx = (px + (sx + 0.5) / samples) / s;
          const wy = (py + (sy + 0.5) / samples) / s;
          const [x, y] = tf(wx, wy);

          let color = null;
          // Background badge (rounded for "any", full-bleed for maskable).
          if (sdRoundRect(x, y, 256, 256, 256, 256, corner) <= 0) {
            color = bgAt(x, y);
            // White page with a folded top-right corner.
            const inPage = sdRoundRect(x, y, 256, 252, 118, 148, 14) <= 0;
            const f = 60; // fold size
            const right = 256 + 118;
            const top = 252 - 148;
            const inCut =
              x > right - f &&
              y < top + f &&
              x - (right - f) + (top + f - y) > f;
            const inFold =
              x >= right - f &&
              x <= right &&
              y >= top &&
              y <= top + f &&
              x - (right - f) <= y - top;
            // Cut corner shows the background; fold flap over the page
            // diagonal; remaining page surface stays white.
            if (inPage && !inCut) color = inFold ? FOLD : PAGE;
            if (color && color !== FOLD) {
              // Signature stroke.
              const inStrokeX = x >= 198 - 12 && x <= 342 + 12;
              if (inStrokeX && Math.abs(y - signatureY(x)) <= 12) color = STROKE;
              // Faint baseline.
              if (y >= 330 && y <= 350 && x >= 198 && x <= 314) color = FAINT;
            }
          }
          if (color) {
            r += color[0];
            g += color[1];
            b += color[2];
            a += 1;
          }
        }
      }
      const n = samples * samples;
      const idx = (py * size + px) * 4;
      if (a > 0) {
        pixels[idx] = Math.round(r / a);
        pixels[idx + 1] = Math.round(g / a);
        pixels[idx + 2] = Math.round(b / a);
        pixels[idx + 3] = Math.round((a / n) * 255);
      }
    }
  }
  return pixels;
}

mkdirSync(OUT_DIR, { recursive: true });
const targets = [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-maskable-512.png', 512, true],
];
for (const [name, size, maskable] of targets) {
  const png = encodePng(size, render(size, maskable));
  writeFileSync(join(OUT_DIR, name), png);
  console.log(`wrote ${name} (${png.length.toLocaleString()} bytes)`);
}
