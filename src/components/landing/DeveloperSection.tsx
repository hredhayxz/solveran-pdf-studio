import { Icon } from '../icons';
import { Reveal } from '../motion/Reveal';

/**
 * Developer & brand identity: who builds Solveran, and the products behind
 * the studio. Credible, minimal, privacy-first.
 */
export function DeveloperSection() {
  return (
    <section id="developer" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 sm:py-24">
      <span className="inline-flex h-8 items-center gap-2 rounded-full bg-tertiary-container px-4 text-xs font-medium text-on-tertiary-container">
        About the developer
      </span>
      <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
        Built by a privacy-first engineer
      </h2>

      <Reveal className="mx-auto mt-10 max-w-2xl">
        <article className="rounded-lg border border-outline-variant bg-surface-container-low p-6 sm:p-8">
          <div className="flex items-center gap-4">
            <span
              aria-hidden="true"
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary-container text-xl font-semibold text-on-primary-container"
            >
              MH
            </span>
            <div className="min-w-0">
              <h3 className="text-xl font-semibold">Md Alhaz Mondal Hredhay</h3>
              <p className="text-sm text-on-surface-variant">
                @hredhayxz — Software Engineer · Founder of{' '}
                <span className="text-on-surface">Solveran</span>
              </p>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-on-surface-variant">
            Building privacy-first, high-performance engineering and utility
            products — including Solveran Pulse and Solveran PDF Studio.
            Everything ships with a simple promise: your data stays on your
            device.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="https://solveran.com"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Solveran website"
              className="m3-state inline-flex min-h-11 items-center gap-2 rounded-full border border-outline-variant px-5 text-sm font-medium ease-emphasized hover:bg-surface-container"
            >
              <Icon name="link" size={16} />
              solveran.com
            </a>
            <a
              href="https://github.com/hredhayxz"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GitHub profile of hredhayxz"
              className="m3-state inline-flex min-h-11 items-center gap-2 rounded-full border border-outline-variant px-5 text-sm font-medium ease-emphasized hover:bg-surface-container"
            >
              <Icon name="github" size={16} />
              github.com/hredhayxz
            </a>
          </div>
        </article>
      </Reveal>
    </section>
  );
}
