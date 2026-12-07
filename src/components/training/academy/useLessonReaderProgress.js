import { useEffect, useRef, useState } from 'react';
import { authedFetch } from '../../../lib/authUtils';
import { resolveLessonReaderPage } from './lessonReaderPages.mjs';

const GUEST_PREFIX = 'sp_academy_guest_topic_receipt_v1:';
const GUEST_COMPLETION = GUEST_PREFIX + 'latest-completed';
const endpoint = '/api/training/academy/lesson-complete';

function readReceipt(key) {
  if (typeof window === 'undefined') return null;
  try {
    const receipt = JSON.parse(window.localStorage.getItem(key));
    return typeof receipt?.guestProof === 'string' && receipt.guestProof.length &&
      Number.isSafeInteger(receipt.readerPage) && receipt.readerPage >= 1 ? receipt : null;
  } catch {
    return null;
  }
}

function saveGuestReceipt(lessonId, lessonNumber, response) {
  const previous = readReceipt(GUEST_PREFIX + lessonId);
  if (previous && (previous.readerPage > response.readerPage || (previous.completed && !response.completed))) return previous;
  const receipt = {
    lessonId, lessonNumber, readerPage: response.readerPage,
    guestProof: response.guestProof, completed: response.completed === true,
  };
  // A later preview can start with the preceding lesson's signed completion.
  window.localStorage.setItem(GUEST_PREFIX + lessonId, JSON.stringify(receipt));
  if (receipt.completed && lessonNumber >= (readReceipt(GUEST_COMPLETION)?.lessonNumber || 0)) {
    window.localStorage.setItem(GUEST_COMPLETION, JSON.stringify(receipt));
  }
  return receipt;
}

export default function useLessonReaderProgress({
  lessonId, lessonNumber, count, requestedPage, readerUserId, readerAccountPending,
  readerMaxPage, readerCompleted, onReaderPageEarned, onReaderPageChange, onGuestReaderProofInvalid,
}) {
  const scope = (readerUserId || 'guest') + '/' + (lessonId || '');
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const [guestState, setGuestState] = useState(null);
  const [serverState, setServerState] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(null);
  useEffect(() => {
    setError('');
    setSending(false);
    return () => {
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [scope]);

  useEffect(() => {
    if (readerUserId || readerAccountPending || !lessonId) return undefined;
    function restore() {
      setGuestState({ scope, receipt: readReceipt(GUEST_PREFIX + lessonId) });
    }
    restore();
    window.addEventListener('storage', restore);
    return () => window.removeEventListener('storage', restore);
  }, [scope, lessonId, readerUserId, readerAccountPending]);

  const guest = guestState?.scope === scope ? guestState.receipt : null;
  const confirmed = serverState?.scope === scope ? serverState.readerPage : 1;
  const ready = !readerAccountPending && (Boolean(readerUserId) || guestState?.scope === scope);
  const completed = ready && (readerUserId ? Boolean(readerCompleted) : Boolean(guest?.completed));
  const frontier = completed ? count : readerUserId ? Math.max(1, Number(readerMaxPage) || 1, confirmed) : guest?.readerPage || 1;
  const wanted = resolveLessonReaderPage(requestedPage, count);
  const pageNumber = ready ? Math.min(wanted, Math.max(frontier, 1)) : 1;
  useEffect(() => {
    if (ready && wanted !== pageNumber) onReaderPageChange?.(pageNumber);
  }, [wanted, pageNumber, ready, onReaderPageChange]);

  async function earnPage(page, answerIndex, final = false) {
    if (!ready || inFlight.current || page > frontier || page !== pageNumber) return null;
    if (page < frontier && !final) return { readerPage: frontier };
    if (final && completed && guest?.guestProof) return guest;
    const controller = new AbortController();
    inFlight.current = controller;
    setSending(true);
    setError('');
    try {
      const guestProof = !readerUserId && (readReceipt(GUEST_PREFIX + lessonId)?.guestProof || readReceipt(GUEST_COMPLETION)?.guestProof);
      const body = {
        action: readerUserId ? 'advance' : final ? 'guest-complete' : 'guest-advance',
        ...(readerUserId ? { expectedUserId: readerUserId } : {}),
        lessonId, page, ...(Number.isInteger(answerIndex) ? { answerIndex } : {}),
        ...(guestProof ? { guestProof } : {}),
      };
      const options = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal };
      const response = readerUserId ? await authedFetch(endpoint, options) : await fetch(endpoint, options);
      const result = await response.json();
      if (controller.signal.aborted || currentScope.current !== scope) return null;
      if (!readerUserId && response.status === 409 && result.code === 'ACADEMY_PREVIEW_PROOF_INVALID') {
        for (const key of Object.keys(window.localStorage)) {
          if (key.startsWith(GUEST_PREFIX)) window.localStorage.removeItem(key);
        }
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
        setServerState({ scope, readerPage: result.readerPage });
        onReaderPageEarned?.(result.readerPage);
      } else {
        const receipt = saveGuestReceipt(lessonId, lessonNumber, result);
        setGuestState({ scope, receipt });
      }
      return result;
    } catch {
      if (!controller.signal.aborted && currentScope.current === scope) {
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

  return { pageNumber, ready, frontier, completed, sending, error, earnPage };
}
