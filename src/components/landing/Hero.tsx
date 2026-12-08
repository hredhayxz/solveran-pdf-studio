import { Icon } from '../icons';
import type { IconName } from '../icons';
import { FEATURED_TOOLS } from '../../lib/tools';
import { Dropzone } from './Dropzone';

/**
 * Landing hero: the trust-first pitch (privacy pills, zero-upload headline)
 * with the drop zone as the single call to action, plus quick-launch chips
 * driven by the shared featured-tool catalog.
 */

const TRUST_PILLS: ReadonlyArray<{ icon: IconName; label: string }> = [
  { icon: 'shield', label: 'Zero Uploads' },
  { icon: 'cloud-off', label: '100% Offline PWA' },
  { icon: 'bolt', label: 'Unlimited Pages' },
];

export function Hero() {
  return (
    <section
      id="top"
      className="mx-auto w-full max-w-7xl px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:pb-24 lg:pt-20"
    >
      {/* Above-the-fold entrance is pure CSS (m3-rise-in): zero JS gating,
          honors prefers-reduced-motion via the global override. */}
      <div className="animate-rise">
      <div className="flex flex-wrap gap-2">
        {TRUST_PILLS.map((pill) => (
          <p
            key={pill.label}
            className="inline-flex h-8 items-center gap-2 rounded-full border border-outline-variant bg-surface-container-low px-4 text-xs font-medium text-on-surface-variant"
          >
            <Icon name={pill.icon} size={14} />
            {pill.label}
          </p>
        ))}
      </div>

      <h1 className="mt-6 max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
        Every PDF tool. Zero uploads. <span className="text-primary">100% yours.</span>
      </h1>

      <p className="mt-4 max-w-2xl text-base text-on-surface-variant sm:text-lg">
        Solveran PDF Studio parses, renders, edits and encrypts your documents entirely on this
        device through WebAssembly — a 100% client-side studio where nothing is ever uploaded.
      </p>

      <Dropzone className="mt-8 max-w-3xl" />
      <div className="mt-6 flex flex-wrap gap-2">
        <p className="sr-only">Quick launch</p>
        {FEATURED_TOOLS.map((tool) => (
          <a
            key={tool.id}
            href="#features"
            aria-label={`Learn about ${tool.name}`}
            className="m3-state inline-flex min-h-9 items-center gap-2 rounded-full border border-outline-variant bg-surface-container-low px-4 text-sm text-on-surface-variant transition-colors ease-emphasized hover:text-on-surface"
          >
            <Icon name={tool.icon as IconName} size={16} />
            {tool.name}
          </a>
        ))}
      </div>

      <p className="mt-6 text-xs text-on-surface-variant">
        Files are processed locally in your browser — nothing is ever uploaded.
      </p>
      </div>
    </section>
  );
}
