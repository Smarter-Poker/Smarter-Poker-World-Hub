import { authedFetch, getAccessToken } from '../../../../lib/authUtils';

function generateClientRunId() {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return `lab-run-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// The course records its own runs with course and phase context. An independent
// lab without a course owner can still record the same measured result.
export function reportAcademyLabRun(onComplete, result) {
  if (!result || !Number.isInteger(result.totalCount) || result.totalCount < 1) {
    return Promise.resolve({ ok: false });
  }
  if (!Number.isInteger(result.correctCount) || result.correctCount < 0 || result.correctCount > result.totalCount) {
    return Promise.resolve({ ok: false });
  }
  const clientRunId = result.clientRunId || generateClientRunId();
  const run = {
    ...result,
    clientRunId,
    accuracyPct: Math.round((100 * result.correctCount) / result.totalCount),
  };
  if (onComplete) return onComplete(run);
  if (getAccessToken()) {
    return authedFetch('/api/training/academy/lab-run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(run),
    })
      .then((response) => {
        if (!response.ok) throw new Error('Unable to save practice result');
        return { ok: response.ok, clientRunId };
      })
      .catch((error) => {
        console.warn('[Academy lab]', error.message);
        return { ok: false, clientRunId };
      });
  }
  return Promise.resolve({ ok: false, clientRunId });
}
