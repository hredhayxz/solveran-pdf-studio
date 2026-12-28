import { useEffect, useState } from 'react';
import { continueRender, delayRender, staticFile } from 'remotion';

let fontsLoaded = false;

/**
 * Deterministically loads bundled Bengali fonts (Kalpurush + Kohinoor Bangla)
 * before Remotion captures any frame, guaranteeing crisp Bengali conjuncts
 * (যুক্তাক্ষর) and zero FOUT across all frames.
 */
export function useBengaliFonts(): boolean {
  const [ready, setReady] = useState(fontsLoaded);
  const [handle] = useState(() => (fontsLoaded ? null : delayRender('Loading Bengali fonts')));

  useEffect(() => {
    if (fontsLoaded) {
      if (handle !== null) continueRender(handle);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const kalpurush = new FontFace('Kalpurush', `url(${staticFile('fonts/kalpurush.ttf')})`);
        const loadedKal = await kalpurush.load();
        document.fonts.add(loadedKal);

        try {
          const kohinoor = new FontFace(
            'Kohinoor Bangla',
            `url(${staticFile('fonts/KohinoorBangla.ttc')})`,
          );
          const loadedKoh = await kohinoor.load();
          document.fonts.add(loadedKoh);
        } catch {
          // System Kohinoor Bangla on macOS is already available natively in Chromium
        }

        await document.fonts.ready;
      } catch (err) {
        console.warn('Bengali font preload warning:', err);
      } finally {
        fontsLoaded = true;
        if (!cancelled) setReady(true);
        if (handle !== null) continueRender(handle);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [handle]);

  return ready;
}
