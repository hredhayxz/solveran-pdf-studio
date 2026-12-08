import { InstallAppButton } from '../InstallAppButton';
import { Icon } from '../icons';
import { Reveal } from '../motion/Reveal';

/**
 * Landing "privacy" section: the zero-upload promise, stated structurally.
 *
 * The architecture diagram is pure HTML/CSS (no images, no requests): the
 * device and browser nodes are where the work happens, and the cloud node is
 * struck through because it is never involved — the visual *is* the claim.
 *
 * A11y contract:
 * - Exactly one `h2` for the section; diagram nodes and the install row use `h3`.
 * - The diagram is one `role="img"` figure with a full text label, so screen
 *   readers get the same story sighted users get; its icons are decorative.
 * - Scroll reveals are enhancement only — strict LazyMotion `m.*` renders
 *   plain elements until the feature bundle streams in, so the section is
 *   fully readable without animation (and fully rendered in jsdom tests).
 */

const PROOF_POINTS = [
  'Zero server — the whole app is static files on a CDN',
  'Zero analytics, cookies or tracking',
  'Zero network use once installed — full offline PWA',
] as const;

export function PrivacySection() {
  return (
    <section id="privacy" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 sm:py-24">
      <p className="inline-flex h-8 items-center gap-2 rounded-full bg-primary-container px-4 text-xs font-medium text-on-primary-container">
        Privacy by architecture
      </p>
      <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
        Your files never leave your device
      </h2>
      <p className="mt-3 max-w-2xl text-on-surface-variant">
        Solveran PDF Studio is a static app that ships a PDF engine to your browser — there is no
        backend to trust and nothing to intercept.
      </p>

      <Reveal>
        <div
          role="img"
          aria-label="Diagram: your device and browser process the PDF; the cloud is not involved"
          className="mt-10"
        >
          <div className="flex flex-col gap-4 md:flex-row md:items-stretch md:gap-6">
            <div className="min-w-0 flex-1 rounded-lg border border-outline-variant bg-surface-container-low p-6">
              <div className="flex h-12 w-12 items-center justify-center rounded-md bg-primary-container text-on-primary-container">
                <Icon name="upload" size={24} />
              </div>
              <h3 className="mt-4 text-lg font-semibold">Your device</h3>
              <p className="mt-2 text-sm leading-relaxed">
                The PDF opens here — it never leaves your file system.
              </p>
            </div>

            <span aria-hidden className="hidden items-center text-on-surface-variant md:flex">
              →
            </span>

            <div className="min-w-0 flex-1 rounded-lg border border-primary bg-primary-container p-6 text-on-primary-container">
              <div className="flex h-12 w-12 items-center justify-center rounded-md bg-primary text-on-primary">
                <Icon name="code" size={24} />
              </div>
              <h3 className="mt-4 text-lg font-semibold">Your browser</h3>
              <p className="mt-2 text-sm leading-relaxed">
                pdf.js, pdf-lib and WebAssembly engines execute locally, in a sandboxed tab.
              </p>
            </div>

            <span aria-hidden className="hidden items-center text-on-surface-variant md:flex">
              →
            </span>

            <div className="min-w-0 flex-1 rounded-lg border border-outline-variant bg-surface-container p-6 text-on-surface-variant">
              <div className="flex h-12 w-12 items-center justify-center rounded-md bg-surface-container-high text-on-surface-variant">
                <Icon name="cloud-off" size={24} />
              </div>
              <h3 className="mt-4 text-lg font-semibold line-through decoration-2">The cloud</h3>
              <p className="mt-2 text-sm leading-relaxed">
                Nothing to upload, nothing to leak. This box never activates.
              </p>
            </div>
          </div>
        </div>
      </Reveal>

      <ul className="mt-8 grid gap-3 sm:grid-cols-3">
        {PROOF_POINTS.map((point) => (
          <li key={point} className="flex items-start gap-3">
            <Icon name="check" size={20} className="mt-0.5 shrink-0 text-primary" />
            <span className="min-w-0">{point}</span>
          </li>
        ))}
      </ul>

      <div className="mt-10 flex flex-col items-start gap-4 rounded-lg border border-outline-variant bg-surface-container-low p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold">Install the offline app</h3>
          <p className="text-sm text-on-surface-variant">
            One click from your browser — then every tool works in Airplane Mode.
          </p>
        </div>
        <InstallAppButton />
      </div>

      <p className="mt-6 text-xs text-on-surface-variant">
        Tip: browser-menu 'Install app' / 'Add to Home Screen' works too.
      </p>
    </section>
  );
}
