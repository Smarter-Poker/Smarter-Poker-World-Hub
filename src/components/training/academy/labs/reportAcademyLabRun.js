import { authedFetch, getAccessToken } from '../../../../lib/authUtils';

// The course records its own runs with course and phase context. An independent
// lab without a course owner can still record the same measured result.
export function reportAcademyLabRun(onComplete, result) {
  if (!Number.isInteger(result.totalCount) || result.totalCount < 1) return;
  if (!Number.isInteger(result.correctCount) || result.correctCount < 0 || result.correctCount > result.totalCount) return;
  const run = { ...result, accuracyPct: Math.round(100 * result.correctCount / result.totalCount) };
  if (onComplete) return onComplete(run);
  if (getAccessToken()) {
    return authedFetch('/api/training/academy/lab-run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(run),
    }).then(response => {
      if (!response.ok) throw new Error('Unable to save practice result');
    }).catch(error => console.warn('[Academy lab]', error.message));
  }
}
