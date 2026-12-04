import { getAccessToken } from '../authUtils';
import { parseTrainingJourneyEvent, trainingJourneyElapsedMs, trainingJourneyLaunchId } from './trainingJourneyContract.mjs';

const MARKER_KEY = 'sp_training_journey_v1';
const MAX_LAUNCHES = 16;
let launches = {};

function recentLaunches() {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(MARKER_KEY) || '{}');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      return { ...saved, ...launches };
    }
  } catch {
    // The current document can still measure the journey without storage.
  }
  return launches;
}

function rememberLaunches(records) {
  launches = Object.fromEntries(Object.entries(records).slice(-MAX_LAUNCHES));
  try {
    window.sessionStorage.setItem(MARKER_KEY, JSON.stringify(launches));
  } catch {
    // Preview privacy settings or quotas cannot prevent gameplay.
  }
}

export function startTrainingJourney(gameId) {
  if (typeof window === 'undefined') return null;
  try {
    const sessionId = `session-${window.crypto.randomUUID()}`;
    const launchId = trainingJourneyLaunchId(sessionId);
    if (!launchId) return null;
    rememberLaunches({ ...recentLaunches(), [launchId]: { gameId, startedAt: Date.now(), stages: [] } });
    recordTrainingJourney(gameId, sessionId, 'play');
    return sessionId;
  } catch {
    // The Arena can still mint its own launch nonce.
    return null;
  }
}

export function recordTrainingJourney(gameId, sessionId, stage, lastSavedAt) {
  if (typeof window === 'undefined') return;
  try {
    const launchId = trainingJourneyLaunchId(sessionId);
    const records = recentLaunches();
    const launch = launchId && records[launchId];
    if (launch?.gameId !== gameId || !Array.isArray(launch?.stages) || launch.stages.includes(stage)) return;

    const elapsedMs = stage === 'decision-ready'
      ? trainingJourneyElapsedMs(launch.startedAt, Date.now())
      : stage === 'results' ? trainingJourneyElapsedMs(lastSavedAt, Date.now()) : undefined;
    const event = parseTrainingJourneyEvent({
      launchId, gameId, stage, viewport: window.innerWidth <= 767 ? 'mobile' : 'desktop',
      ...(elapsedMs !== undefined ? { elapsedMs } : {}),
    });
    const accessToken = getAccessToken();
    if (!event || !accessToken) return;
    rememberLaunches({ ...records, [launchId]: { ...launch, stages: [...launch.stages, stage] } });
    // Journey measurements must not refresh authentication, block a route
    // transition or retry writes when the network outcome is unknown.
    void fetch('/api/training/journey', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify(event),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Analytics failures are isolated from play and saved progress.
  }
}
