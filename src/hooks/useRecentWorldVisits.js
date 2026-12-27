import { useCallback, useSyncExternalStore } from 'react';
import { useAvatar } from '../contexts/AvatarContext';
import {
  EMPTY_RECENT_WORLD_VISITS,
  readRecentWorldVisits,
  recentWorldHeading,
  recordRecentWorldVisit,
  selectRecentWorldCards,
  subscribeRecentWorldVisits,
} from '../state/recentWorldVisits.mjs';

const getServerSnapshot = () => EMPTY_RECENT_WORLD_VISITS;

export function useRecentWorldVisits(availableIds) {
  const { user, initializing } = useAvatar();
  const userId = initializing ? undefined : user?.id ?? null;
  const subscribe = useCallback(
    (listener) => subscribeRecentWorldVisits(userId, listener),
    [userId]
  );
  const getSnapshot = useCallback(() => readRecentWorldVisits(userId), [userId]);
  const recentIds = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const recordVisit = useCallback(
    (cardId) => recordRecentWorldVisit(cardId, userId),
    [userId]
  );

  const cardIds = selectRecentWorldCards(recentIds, availableIds);
  return { cardIds, recentIds, heading: recentWorldHeading(cardIds, recentIds), recordVisit };
}
