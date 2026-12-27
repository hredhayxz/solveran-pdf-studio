import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { LazyMotion, MotionConfig, m } from 'framer-motion';
import type { FeatureBundle } from 'framer-motion';

/**
 * App-level Framer Motion provider using the strict LazyMotion pattern.
 *
 * Safety contract: content is NEVER gated on JavaScript. Sections render
 * fully visible by default and hand over to the animation runtime only
 * after the `domAnimation` feature bundle has actually loaded (and only
 * then start their entrance animations). If the chunk fails — e.g. a stale
 * service worker serving an old index.html that references a purged hashed
 * chunk — the page stays fully usable in its plain-rendered form.
 *
 * `reducedMotion="user"` makes every m.* animation honor the OS
 * "reduce motion" preference, which the CSS-only override in base.css
 * cannot do (framer-motion animates via rAF, not CSS).
 */
const loadFeatures = async (): Promise<FeatureBundle> => {
  const mod = await import('framer-motion');
  return mod.domAnimation;
};

export function AppLazyMotion({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

/**
 * Scroll-triggered reveal (runs once). Starts as a plain visible wrapper;
 * once the animation features are loaded it swaps to an m.div that animates
 * from a slight offset when scrolled into view. Below-fold content never
 * flashes during the swap, and no user ever faces invisible content.
 */
export function Reveal({
  children,
  delay = 0,
  y = 18,
  className,
}: {
  children: ReactNode;
  /** Seconds to stagger by (used by grids). */
  delay?: number;
  y?: number;
  className?: string;
}) {
  const [featuresReady, setFeaturesReady] = useState(false);

  useEffect(() => {
    let alive = true;
    import('framer-motion')
      .then(() => {
        if (alive) setFeaturesReady(true);
      })
      .catch(() => {
        /* Chunk unavailable: remain a plain, fully visible wrapper. */
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!featuresReady) {
    return (
      <div className={className} data-reveal="plain">
        {children}
      </div>
    );
  }

  return (
    <m.div
      className={className}
      data-reveal="animated"
      initial={{ opacity: 1, y: Math.min(y, 10) }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -8% 0px' }}
      transition={{ duration: 0.45, delay, ease: [0.05, 0.7, 0.1, 1] }}
    >
      {children}
    </m.div>
  );
}
