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
    return subscribeWorldHubRouteVisits(events, () => current.current);
  }, [events, isReady, isFallback, initializing, userId]);

  return null;
}
