import { useCallback, useEffect, useRef, useState } from 'react';
import { authedFetch, getAuthUser } from '../../../lib/authUtils';
import { resolveLessonReaderPage } from './lessonReaderPages.mjs';
import {
  OFFLINE_SAVED_STATUS,
  OFFLINE_SYNCED_STATUS,
  enqueueOfflineCompletion,
  flushOfflineCompletions,
  isOfflineOrTransientFailure,
  readOfflineCompletions,
  removeOfflineCompletion,
} from '../../../lib/academy/offlineCompletionQueue.mjs';

import { readGuestReceipt, saveGuestReceipt, latestGuestCompletion } from '../../../lib/academy/guestReaderReceipts.mjs';

const DEFAULT_ENDPOINT = '/api/training/academy/lesson-complete';

// Course 2 (Days 31-60) passes its own checkpoint endpoint, which keeps the
// same advance contract ({ success, userId, lessonId, readerPage }).
export default function useLessonReaderProgress({
  lessonId, lessonNumber, count, requestedPage, readerUserId, readerAccountPending,
  readerMaxPage, readerCompleted, offlineStudy, onReaderPageEarned, onReaderPageChange, onGuestReaderProofInvalid,
  onOfflineSynced, endpoint = DEFAULT_ENDPOINT,
}) {
  const courseType = String(endpoint || '').includes('course2') ? 'course-2' : 'course-1';
  const scope = (readerUserId || 'guest') + '/' + (lessonId || '');
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const [guestState, setGuestState] = useState(null);
  const [serverState, setServerState] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [offlineStatus, setOfflineStatus] = useState('');
  const inFlight = useRef(null);
  const onOfflineSyncedRef = useRef(onOfflineSynced);
  onOfflineSyncedRef.current = onOfflineSynced;
  useEffect(() => {
    setError('');
    setSending(false);
    if (readerUserId && lessonId) {
      const queued = readOfflineCompletions(readerUserId);
      setOfflineStatus(queued.some((item) => item.lessonId === lessonId) ? OFFLINE_SAVED_STATUS : '');
    } else {
      setOfflineStatus('');
    }
    return () => {
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [scope, readerUserId, lessonId]);

  const flushQueued = useCallback(async () => {
    if (!readerUserId) return null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
    const result = await flushOfflineCompletions({
      userId: readerUserId,
      courseType,
      currentUserId: () => getAuthUser()?.id,
      sendFn: (item) => authedFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'complete',
          expectedUserId: readerUserId,
          lessonId: item.lessonId,
          page: item.payload?.page,
          answerIndex: item.payload?.answerIndex,
          ...(courseType === 'course-1' ? { labCompleted: Boolean(item.payload?.labCompleted) } : {}),
        }),
      }),
    });
    if (result.flushedCount > 0) {
      setOfflineStatus(OFFLINE_SYNCED_STATUS);
      onOfflineSyncedRef.current?.(result);
    }
    return result;
  }, [readerUserId, courseType, endpoint]);

  useEffect(() => {
    if (!readerUserId || typeof window === 'undefined') return undefined;
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      void flushQueued();
    }
    const onOnline = () => { void flushQueued(); };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [readerUserId, flushQueued]);

  const queueOfflineLesson = useCallback(({ page, answerIndex, payload = {} } = {}) => {
    if (!readerUserId || !lessonId) return false;
    const queued = enqueueOfflineCompletion({
      userId: readerUserId,
      lessonId,
      courseType,
      payload: { page, answerIndex, ...payload },
    });
    if (queued.some((item) => item.lessonId === lessonId)) {
      setOfflineStatus(OFFLINE_SAVED_STATUS);
      return true;
    }
    return false;
  }, [readerUserId, lessonId, courseType]);

  useEffect(() => {
    if (readerUserId || readerAccountPending || !lessonId) return undefined;
    function restore() {
      setGuestState({ scope, receipt: readGuestReceipt(lessonId) });
    }
    restore();
    window.addEventListener('storage', restore);
    return () => window.removeEventListener('storage', restore);
  }, [scope, lessonId, readerUserId, readerAccountPending]);

  const guest = guestState?.scope === scope ? guestState.receipt : null;
  const confirmed = serverState?.scope === scope ? serverState.readerPage : 1;
  const ready = !readerAccountPending && (Boolean(readerUserId) || guestState?.scope === scope);
  const completed = ready && (readerUserId ? Boolean(readerCompleted) : Boolean(guest?.completed));
  const studyKey = 'sp_academy_offline_read_v1:' + scope;
  let studyPage = 1;
  if (offlineStudy) {
    try { studyPage = Math.min(count, Math.max(1, Number(window.localStorage.getItem(studyKey)) || 1)); } catch {}
  }
  const onlineFrontier = completed ? count : readerUserId ? Math.max(1, Number(readerMaxPage) || 1, confirmed) : guest?.readerPage || 1;
  const frontier = Math.max(studyPage, onlineFrontier);
  const wanted = resolveLessonReaderPage(requestedPage, count);
  const pageNumber = ready ? Math.min(wanted, Math.max(frontier, 1)) : 1;
  useEffect(() => {
    if (ready && wanted !== pageNumber) onReaderPageChange?.(pageNumber);
  }, [wanted, pageNumber, ready, onReaderPageChange]);

  async function earnPage(page, answerIndex, final = false) {
    if (!ready || inFlight.current || page > frontier || page !== pageNumber) return null;
    if (page < frontier && !final) return { readerPage: frontier };
    if (offlineStudy) {
      if (final) {
        if (readerUserId && queueOfflineLesson({ page, answerIndex })) return { offlineQueued: true };
        return null;
      }
      try {
        window.localStorage.setItem(studyKey, String(Math.max(frontier, page + 1)));
        return { offlineReview: true };
      } catch {
        setError('This Device Could Not Save Your Offline Reading Place.');
        return null;
      }
    }
    if (final && readerUserId && typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (queueOfflineLesson({ page, answerIndex })) return { offlineQueued: true };
      return null;
    }
    if (final && completed && guest?.guestProof) return guest;
    const controller = new AbortController();
    inFlight.current = controller;
    setSending(true);
    setError('');
    try {
      const guestProof = !readerUserId && (readGuestReceipt(lessonId)?.guestProof || readGuestReceipt(latestGuestCompletion)?.guestProof);
      const body = {
        action: readerUserId ? 'advance' : final ? 'guest-complete' : 'guest-advance',
        ...(readerUserId ? { expectedUserId: readerUserId } : {}),
        lessonId, page, ...(Number.isInteger(answerIndex) ? { answerIndex } : {}),
        ...(guestProof ? { guestProof } : {}),
      };
      const options = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal };
      const response = readerUserId ? await authedFetch(endpoint, options) : await fetch(endpoint, options);
      if (final && readerUserId && isOfflineOrTransientFailure(response)) {
        if (queueOfflineLesson({ page, answerIndex })) return { offlineQueued: true };
      }
      const result = await response.json();
      if (controller.signal.aborted || currentScope.current !== scope) return null;
      if (!readerUserId && response.status === 409 && result.code === 'ACADEMY_PREVIEW_PROOF_INVALID') {
        setGuestState({ scope, receipt: null });
        setError('Your saved preview expired. Start with the first page to save your progress again.');
        onGuestReaderProofInvalid?.();
        return null;
      }
      if (!response.ok || result.success !== true || result.lessonId !== lessonId ||
          !Number.isSafeInteger(result.readerPage) || result.readerPage < (final ? page : page + 1) ||
          (readerUserId ? result.userId !== readerUserId : !result.guestProof || (final && result.completed !== true))) {
        setError(response.status === 422 ? 'Choose the correct answer to continue.' :
          response.status === 409 ? 'Finish the earlier pages in order before continuing.' :
          'Your place could not be saved. Select Next to try again.');
        return null;
      }
      if (readerUserId) {
        if (final) removeOfflineCompletion(readerUserId, lessonId);
        setServerState({ scope, readerPage: result.readerPage });
        onReaderPageEarned?.(result.readerPage);
      } else {
        const receipt = saveGuestReceipt(lessonId, lessonNumber, result);
        setGuestState({ scope, receipt });
      }
      return result;
    } catch (err) {
      if (!controller.signal.aborted && currentScope.current === scope) {
        if (final && readerUserId && isOfflineOrTransientFailure(null, err) && queueOfflineLesson({ page, answerIndex })) {
          return { offlineQueued: true };
        }
        setError('Your place could not be saved. Check your connection and select Next to try again.');
      }
      return null;
    } finally {
      if (inFlight.current === controller) {
        inFlight.current = null;
        setSending(false);
      }
    }
  }

  return { pageNumber, ready, frontier, completed, sending, error, offlineStatus, earnPage, queueOfflineLesson };
}
