import { InstallAppButton } from './components/InstallAppButton';
import { ThemeToggle } from './components/ThemeToggle';
import { AppLazyMotion } from './components/motion/Reveal';
import { Hero } from './components/landing/Hero';
import { FeaturesGrid } from './components/landing/FeaturesGrid';
import { PrivacySection } from './components/landing/PrivacySection';
import { DeveloperSection } from './components/landing/DeveloperSection';
import { Footer } from './components/landing/Footer';

/**
 * Solveran PDF Studio landing experience. Fluid from 320px phones to 2560px+
 * ultrawides (centered max-w-7xl editorial sections on full-bleed surfaces).
 */
export default function App() {
  return (
    <AppLazyMotion>
      <div className="flex min-h-screen flex-col bg-surface text-on-surface">
        <header className="app-bar sticky top-0 z-40 border-b border-outline-variant bg-surface-container-low">
          <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
            <a href="#top" className="m3-state flex min-h-11 min-w-0 items-center gap-3 rounded-full py-1 pl-1 pr-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary-container text-on-primary-container">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
                  <path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm8 1.5V8h4.5L14 3.5ZM8 12h8v2H8v-2Zm0 4h8v2H8v-2Z" />
                </svg>
              </span>
              <span className="truncate text-base font-semibold tracking-tight sm:text-lg">
                Solveran <span className="text-primary">PDF Studio</span>
              </span>
            </a>
            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              <InstallAppButton />
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main>
          <Hero />
          <FeaturesGrid />
          <PrivacySection />
          <DeveloperSection />
        </main>

        <Footer />
      </div>
    </AppLazyMotion>
  );
}
