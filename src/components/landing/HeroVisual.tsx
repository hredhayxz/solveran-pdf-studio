import { Icon } from '../icons';
import { Logo } from '../Logo';

/**
 * Hero illustration: a document mock the product "works on" while you look
 * at it — a scan pass sweeps the page, a redaction bar and a signature stroke
 * sit where the editor would put them, and capability chips float around it.
 *
 * Pure CSS motion (see base.css), so the above-the-fold hero never waits on a
 * JS animation runtime, and `prefers-reduced-motion` collapses it to a still
 * frame. Decorative: hidden from assistive tech.
 */
export function HeroVisual() {
  return (
    <div aria-hidden="true" className="relative hidden justify-center lg:flex">
      <div className="relative h-[430px] w-[330px]">
        {/* Document card */}
        <div className="relative h-full overflow-hidden rounded-2xl border border-outline-variant bg-surface shadow-[0_28px_60px_-28px_rgba(11,87,208,0.45)]">
          <div className="flex items-center gap-2 border-b border-outline-variant bg-surface-container-low px-4 py-3">
            <Logo size={22} />
            <span className="truncate text-xs font-medium text-on-surface">quarterly-report.pdf</span>
            <span className="ml-auto inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-secondary-container px-2 text-[10px] font-medium text-on-secondary-container">
              <Icon name="cloud-off" size={10} /> local
            </span>
          </div>

          <div className="flex flex-col gap-3 p-5">
            <div className="h-3 w-2/3 rounded-full bg-on-surface/75" />
            <div className="h-2 w-1/2 rounded-full bg-on-surface/20" />
            <div className="mt-2 flex flex-col gap-2">
              <div className="h-2 w-full rounded-full bg-on-surface/12" />
              <div className="h-2 w-11/12 rounded-full bg-on-surface/12" />
              <div className="h-2 w-4/5 rounded-full bg-on-surface/12" />
            </div>

            {/* Redacted block */}
            <div className="mt-3 flex items-center gap-2">
              <div className="h-6 w-32 rounded-sm bg-on-surface/85" />
              <span className="inline-flex items-center gap-1 rounded-full bg-error-container px-2 py-0.5 text-[10px] font-medium text-on-error-container">
                <Icon name="tool-redact" size={10} /> redacted
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <div className="h-2 w-full rounded-full bg-on-surface/12" />
              <div className="h-2 w-3/4 rounded-full bg-on-surface/12" />
            </div>

            {/* Signature stroke, echoing the logo mark */}
            <svg viewBox="0 0 220 70" className="mt-2 h-14 w-full text-primary" fill="none">
              <path
                d="M8 46c18-30 38 26 58-2s30-26 44-6 26 14 44-8"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <path d="M8 62h150" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.25" />
            </svg>
          </div>

          {/* Scan pass */}
          <div className="animate-scan-pass pointer-events-none absolute inset-x-5 top-16 h-16 rounded-lg bg-[linear-gradient(to_bottom,transparent,color-mix(in_oklab,var(--md-sys-color-primary)_22%,transparent),transparent)]" />
        </div>

        {/* Floating capability chips */}
        <div className="animate-float absolute -left-10 top-24 flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-high px-3 py-1.5 text-xs font-medium text-on-surface shadow-sm">
          <Icon name="lock" size={13} /> AES-256
        </div>
        <div className="animate-float-slow absolute -right-8 top-52 flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-high px-3 py-1.5 text-xs font-medium text-on-surface shadow-sm">
          <Icon name="bolt" size={13} /> 60 fps
        </div>
        <div className="animate-float absolute -right-2 bottom-8 flex items-center gap-1.5 rounded-full border border-outline-variant bg-primary-container px-3 py-1.5 text-xs font-medium text-on-primary-container shadow-sm">
          <Icon name="shield" size={13} /> never uploaded
        </div>
      </div>
    </div>
  );
}