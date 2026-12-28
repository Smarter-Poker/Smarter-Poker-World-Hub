import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

const query = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null);

function subscribe(changed) {
  const media = query();
  if (!media) return () => {};
  if (media.addEventListener) media.addEventListener('change', changed);
  else media.addListener?.(changed);
  return () => {
    if (media.removeEventListener) media.removeEventListener('change', changed);
    else media.removeListener?.(changed);
  };
}

/**
 * Has this person asked for less motion? Right on the first render, and live.
 *
 * Four copies of this answered `false` first and corrected themselves a render later. Every
 * window that opened then started its full animation and dropped it half way, for exactly the
 * people who asked for none, and that start and stop crashed the WebKit the browser checks run
 * (2026-12-27: 12 crashes in 680 openings, none in 240 without the animation).
 * The server cannot know, so it answers `false` and the browser settles it before paint.
 */
export function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribe, () => Boolean(query()?.matches), () => false);
}
