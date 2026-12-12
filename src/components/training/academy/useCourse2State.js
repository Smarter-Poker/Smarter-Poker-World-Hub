import { useCallback, useEffect, useRef, useState } from 'react';
import { authedFetch, getAuthUser, useAuthUser } from '../../../lib/authUtils';
import {
  OFFLINE_SAVED_STATUS,
  OFFLINE_SYNCED_STATUS,
  enqueueOfflineCompletion,
  flushOfflineCompletions,
} from '../../../lib/academy/offlineCompletionQueue.mjs';

export const COURSE2_ENDPOINT = '/api/training/academy/course2';

/**
 * Loads the learner's Course 2 state from /api/training/academy/course2, with
 * an optional unit (lesson text) or assessment (blind questions). Signed-out
 * visitors get { signedIn: false } and no request is made. Automatically
 * flushes queued offline Course 2 lesson completions on mount when online and
 * whenever connectivity returns.
 */
export default function useCourse2State(query = '') {
  const { user, loading: authLoading } = useAuthUser();
  const [state, setState] = useState({ loading: true, data: null, error: '', status: 0 });
  const [offlineSyncStatus, setOfflineSyncStatus] = useState('');
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (authLoading) return;
    const mine = ++seq.current;
    if (!user?.id) {
      setState({ loading: false, data: null, error: '', status: 401 });
      return;
    }
    setState((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      const response = await authedFetch(COURSE2_ENDPOINT + (query ? `?${query}` : ''));
      const data = await response.json().catch(() => null);
      if (mine !== seq.current) return;
      if (!response.ok || !data?.success) {
        setState({ loading: false, data: null, status: response.status,
          error: data?.error || 'Course 2 Could Not Be Loaded. Please Try Again.', code: data?.code || null, nextHref: data?.nextHref || null });
        return;
      }
      setState({ loading: false, data, error: '', status: 200 });
    } catch {
      if (mine === seq.current) setState({ loading: false, data: null, status: 0, error: 'Check Your Connection And Try Again.' });
    }
  }, [authLoading, user?.id, query]);

  const flushQueuedCompletions = useCallback(async () => {
    if (authLoading || !user?.id) return null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
    const result = await flushOfflineCompletions({
      userId: user.id,
      courseType: 'course-2',
      currentUserId: () => getAuthUser()?.id,
      sendFn: (item) => authedFetch(COURSE2_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'complete',
          expectedUserId: user.id,
          lessonId: item.lessonId,
          page: item.payload?.page,
          answerIndex: item.payload?.answerIndex,
        }),
      }),
    });
    if (result.flushedCount > 0) {
      setOfflineSyncStatus(OFFLINE_SYNCED_STATUS);
      void load();
    }
    return result;
  }, [authLoading, user?.id, load]);

  const queueOfflineCompletion = useCallback(({ lessonId, page, answerIndex } = {}) => {
    if (!user?.id || !lessonId) return false;
    const queued = enqueueOfflineCompletion({
      userId: user.id,
      lessonId,
      courseType: 'course-2',
      payload: { page, answerIndex },
    });
    if (queued.some((item) => item.lessonId === lessonId)) {
      setOfflineSyncStatus(OFFLINE_SAVED_STATUS);
      return true;
    }
    return false;
  }, [user?.id]);

  useEffect(() => {
    if (authLoading) return undefined;
    if (!user?.id) {
      setOfflineSyncStatus('');
      void load();
      return undefined;
    }
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      void flushQueuedCompletions().finally(() => { void load(); });
    } else {
      void load();
    }
    if (typeof window === 'undefined') return undefined;
    const onOnline = () => { void flushQueuedCompletions(); };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [authLoading, user?.id, load, flushQueuedCompletions]);

  return {
    ...state,
    user,
    signedIn: Boolean(user?.id),
    authLoading,
    reload: load,
    setData: (updater) => setState((prev) => ({
      ...prev,
      data: typeof updater === 'function' ? updater(prev.data) : updater,
    })),
    offlineSyncStatus,
    queueOfflineCompletion,
    flushOfflineCompletions: flushQueuedCompletions,
  };
}
