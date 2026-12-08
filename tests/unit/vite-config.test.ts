// @vitest-environment node
// The Vite config imports the PWA plugin (which pulls in workbox-build's
// Node APIs) — run in the pure Node environment, not jsdom.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import viteConfig from '../../vite.config';
import { manualChunk } from '../../src/build/chunking';
import {
  pwaManifest,
  pwaNavigateFallback,
  pwaRegisterType,
} from '../../src/build/pwa';

/**
 * Build-config contract: PWA plugin present with offline precaching, and the
 * lazy-chunk wiring actually points at the shared manualChunk function.
 */
describe('vite build configuration', () => {
  const config = viteConfig as unknown as {
    plugins: unknown[];
    build: {
      target: string;
      cssCodeSplit: boolean;
      rollupOptions: { output: { manualChunks: unknown } };
    };
  };

  it('registers the PWA plugin', () => {
    const names = config.plugins.flat().map((plugin) => (plugin as { name?: string })?.name ?? '');
    expect(names.some((name) => /pwa/i.test(name))).toBe(true);
  });

  it('targets modern baseline and never splits CSS per-chunk', () => {
    expect(config.build.target).toBe('es2022');
    expect(config.build.cssCodeSplit).toBe(false);
  });

  it('wires the shared manual chunk resolver into rollup', () => {
    expect(config.build.rollupOptions.output.manualChunks).toBe(manualChunk);
  });

  describe('pwa identity', () => {
    it('auto-updates the service worker', () => {
      expect(pwaRegisterType).toBe('autoUpdate');
    });

    it('falls back to the SPA shell for offline navigations', () => {
      expect(pwaNavigateFallback).toBe('/index.html');
    });

    it('declares a standalone installable app identity', () => {
      expect(pwaManifest.name).toBe('Solveran PDF Studio');
      expect(pwaManifest.short_name).toBe('PDF Studio');
      expect(pwaManifest.display).toBe('standalone');
      expect(pwaManifest.start_url).toBe('/');
      expect(pwaManifest.theme_color).toBe('#0b57d0');
    });

    it('ships any-purpose 192/512 icons plus a maskable 512 icon', () => {
      const icons = pwaManifest.icons ?? [];
      const sizes = icons.map((icon) => `${icon.sizes}:${icon.purpose}`);
      expect(sizes).toContain('192x192:any');
      expect(sizes).toContain('512x512:any');
      expect(sizes).toContain('512x512:maskable');
    });

    it('references real PNG files on disk with matching dimensions', () => {
      const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      for (const icon of pwaManifest.icons ?? []) {
        const path = resolve(process.cwd(), 'public', icon.src.replace(/^\//, ''));
        expect(existsSync(path), `${path} exists`).toBe(true);
        const buf = readFileSync(path);
        expect(buf.subarray(0, 8).equals(PNG_MAGIC), `${icon.src} is a valid PNG`).toBe(true);
        const dimensions = `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
        expect(dimensions).toBe(icon.sizes);
      }
    });
  });
});
