import { useEffect } from 'react';
import { getAccessToken, getAuthUserId } from '../lib/authUtils';
import { toast } from '../stores/toastStore';
import { startWorldTour } from './worldTour';

const REPLAY = 'sp:watch-world-tutorial';
export function watchWorldTour() {
  window.dispatchEvent(new Event(REPLAY));
}

// The page, not the drawer, owns playback. Closing the drawer must not tear
// down the tour. A route or account change tears down even an in-flight load.
export function useWorldTour(world, accountId, ready) {
  useEffect(() => {
    if (!world) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    function start(manual) {
      startWorldTour({
        world,
        accountId,
        currentUser: getAuthUserId,
        token: getAccessToken,
        signal,
        manual,
      }).catch(() => {
        if (manual && !signal.aborted) toast.error('Tutorial Unavailable. Please Try Again.');
      });
    }
    const replay = () => start(true);
    window.addEventListener(REPLAY, replay);
    if (ready && accountId) {
      if (document.hidden) {
        document.addEventListener('visibilitychange', () => start(false), { once: true, signal });
      } else start(false);
    }
    return () => {
      window.removeEventListener(REPLAY, replay);
      controller.abort();
    };
  }, [world, accountId, ready]);
}
