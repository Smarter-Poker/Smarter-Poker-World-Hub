export const TRAINING_JOURNEY_STAGES = Object.freeze([
  'play', 'decision-ready', 'answer-saved', 'results',
  'launch-failed', 'load-failed', 'answer-failed', 'advance-failed', 'completion-failed',
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const EVENT_FIELDS = ['launchId', 'gameId', 'stage', 'viewport'];
const TIMED_STAGES = new Set(['decision-ready', 'results']);
const MAX_ELAPSED_MS = 10 * 60 * 1000;

export function trainingJourneyElapsedMs(startedAt, finishedAt) {
  const elapsed = finishedAt - startedAt;
  return Number.isFinite(startedAt) && Number.isFinite(finishedAt) && elapsed >= 0 && elapsed <= MAX_ELAPSED_MS
    ? Math.round(elapsed)
    : undefined;
}

export function trainingJourneyLaunchId(sessionId) {
  if (typeof sessionId !== 'string' || !sessionId.startsWith('session-')) return null;
  const launchId = sessionId.slice('session-'.length);
  return UUID_RE.test(launchId) ? launchId : null;
}

export function parseTrainingJourneyEvent(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).some(field => !EVENT_FIELDS.includes(field) && field !== 'elapsedMs')
    || !EVENT_FIELDS.every(field => Object.hasOwn(body, field))) return null;

  const { launchId, gameId, stage, viewport, elapsedMs } = body;
  if (typeof launchId !== 'string' || !UUID_RE.test(launchId)
    || typeof gameId !== 'string' || !/^[a-z0-9-]{1,100}$/.test(gameId)
    || !TRAINING_JOURNEY_STAGES.includes(stage)
    || !['mobile', 'desktop'].includes(viewport)) return null;

  if (Object.hasOwn(body, 'elapsedMs')
    && (!TIMED_STAGES.has(stage) || !Number.isInteger(elapsedMs) || elapsedMs < 0 || elapsedMs > MAX_ELAPSED_MS)) return null;

  return { launchId, gameId, stage, viewport, ...(elapsedMs !== undefined ? { elapsedMs } : {}) };
}
