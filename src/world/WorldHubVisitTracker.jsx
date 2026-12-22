import { useEffect, useRef } from 'react';
import { useRouter } from 'next/router';
import { useAvatar } from '../contexts/AvatarContext';
import { subscribeWorldHubRouteVisits } from '../state/recentWorldVisits.mjs';

export default function WorldHubVisitTracker() {
  const router = useRouter();
  const { user, initializing } = useAvatar();
  const userId = initializing ? undefined : user?.id ?? null;
  const current = useRef({ router, userId });
  current.current = { router, userId };
  const { events, isReady, isFallback } = router;

  useEffect(() => {
    if (!isReady || initializing) return;
    // The directory is large and this component is on every page: load it after
    // the page, and only to remember where the player went.
    let live = true;
    const remember = url => {
      if (current.current.userId === undefined) return;
      import('../lib/hub/personal.mjs').then(({ destinationForRoute, recordDestination }) => {
        const id = destinationForRoute(url);
        if (live && id) recordDestination(current.current.userId, id);
      }).catch(() => {});
    };
    events.on('routeChangeComplete', remember);
    remember(current.current.router.asPath);
    const stop = subscribeWorldHubRouteVisits(events, () => current.current);
    return () => {
      live = false;
      events.off('routeChangeComplete', remember);
      stop();
    };
  }, [events, isReady, isFallback, initializing, userId]);

  return null;
}
