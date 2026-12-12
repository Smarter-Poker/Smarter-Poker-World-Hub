/**
 * POKER ACADEMY COMMUTE / HANDS-FREE LISTEN MODE
 * ===========================================================================
 * Browser-safe helpers for hands-free listening inside LessonVoiceBar:
 *
 *   1. Screen Wake Lock (createScreenWakeLock): keeps the screen awake while
 *      recorded voice playback or Commute Mode is active, releases cleanly on
 *      pause, stop, audio end (when not auto-advancing) or unmount, and
 *      re-acquires on visibilitychange when returning to a visible tab while
 *      still playing. Completely safe when navigator.wakeLock is unsupported
 *      or denied.
 *   2. Media Session metadata and lock-screen action builders
 *      (buildCommuteMediaMetadata, buildCommuteMediaHandlers): supplies lesson
 *      title, chapter/album and Smarter.Poker Poker Academy artwork plus
 *      play, pause, stop, previoustrack and nexttrack handlers for
 *      academyMediaCoordinator so narration and lesson videos never collide.
 *
 * Zero external imports; works in SSR, browsers and Node unit tests.
 * ===========================================================================
 */

export const COMMUTE_ARTWORK = Object.freeze([
  Object.freeze({ src: '/icons/smarter-crest-192.png', sizes: '192x192', type: 'image/png' }),
  Object.freeze({ src: '/icons/smarter-crest-512.png', sizes: '512x512', type: 'image/png' }),
]);

/** MediaMetadata init for lock-screen / CarPlay / Bluetooth controls. */
export function buildCommuteMediaMetadata({ title, album, chapter, pageIndex, totalPages } = {}) {
  const baseTitle = String(title || '').trim() || 'Poker Academy Lesson';
  const showPage = Number.isInteger(pageIndex) && pageIndex >= 0 && Number.isInteger(totalPages) && totalPages > 0;
  const fullTitle = showPage ? `${baseTitle} (Page ${pageIndex + 1} Of ${totalPages})` : baseTitle;
  const albumTitle = String(chapter || album || '').trim() || 'Poker Academy';
  return {
    title: fullTitle,
    artist: 'Smarter.Poker Poker Academy',
    album: albumTitle,
    artwork: COMMUTE_ARTWORK.map((item) => ({ ...item })),
  };
}

/** Media Session action handlers compatible with academyMediaCoordinator. */
export function buildCommuteMediaHandlers({ onPlay, onPause, onStop, onPrevPage, onNextPage } = {}) {
  return {
    play: typeof onPlay === 'function' ? () => onPlay() : null,
    pause: typeof onPause === 'function' ? () => onPause() : null,
    stop: typeof onStop === 'function' ? () => onStop() : null,
    previoustrack: typeof onPrevPage === 'function' ? () => onPrevPage() : null,
    nexttrack: typeof onNextPage === 'function' ? () => onNextPage() : null,
  };
}

/**
 * Screen Wake Lock controller with visibilitychange re-acquisition and
 * race-safe release. Guarded so unsupported or denied wake locks never throw.
 */
export function createScreenWakeLock({
  nav = typeof navigator !== 'undefined' ? navigator : null,
  doc = typeof document !== 'undefined' ? document : null,
} = {}) {
  let sentinel = null;
  let wanted = false;
  let requesting = false;
  let disposed = false;

  const isVisible = () => {
    if (!doc) return true;
    if (doc.hidden === true) return false;
    if (typeof doc.visibilityState === 'string' && doc.visibilityState !== 'visible') return false;
    return true;
  };

  async function acquire() {
    if (disposed) return false;
    wanted = true;
    if (sentinel || requesting || !isVisible()) return Boolean(sentinel);
    const requestFn = nav?.wakeLock?.request;
    if (typeof requestFn !== 'function') return false;
    requesting = true;
    try {
      const lock = await requestFn.call(nav.wakeLock, 'screen');
      if (!lock) return false;
      if (disposed || !wanted) {
        try { await lock.release?.(); } catch {}
        return false;
      }
      sentinel = lock;
      const onRelease = () => {
        if (sentinel === lock) sentinel = null;
      };
      try {
        lock.addEventListener?.('release', onRelease);
      } catch {}
      return true;
    } catch {
      return false;
    } finally {
      requesting = false;
    }
  }

  async function release() {
    wanted = false;
    const current = sentinel;
    sentinel = null;
    if (!current) return false;
    try {
      await current.release?.();
    } catch {}
    return true;
  }

  function onVisibilityChange() {
    if (disposed) return;
    if (isVisible() && wanted && !sentinel) {
      void acquire();
    }
  }

  try {
    doc?.addEventListener?.('visibilitychange', onVisibilityChange);
  } catch {}

  function dispose() {
    disposed = true;
    wanted = false;
    try {
      doc?.removeEventListener?.('visibilitychange', onVisibilityChange);
    } catch {}
    return release();
  }

  return {
    acquire,
    release,
    dispose,
    isActive: () => Boolean(sentinel),
    isWanted: () => wanted,
  };
}
