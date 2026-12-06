import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getGameById } from '../../../src/data/TRAINING_LIBRARY';
import { parseTrainingJourneyEvent } from '../../../src/lib/training/trainingJourneyContract.mjs';
import { runTrainingPersistenceQuery } from '../../../src/lib/training/trainingPersistence.mjs';

export const config = { api: { bodyParser: { sizeLimit: '1kb' } } };

let supabase;
function getSupabase() {
  if (!supabase) {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }
  return supabase;
}

let _timingLoader = null;
async function attachJourneyTiming(res) {
  try {
    if (!_timingLoader) _timingLoader = import('../../../src/utils/trainingApiUtils');
    const mod = await _timingLoader;
    if (typeof mod?.withTiming === 'function') {
      mod.withTiming(res);
      return;
    }
  } catch {
    _timingLoader = null;
  }
  const startedAt = Date.now();
  let applied = false;
  const apply = () => {
    if (applied || res?.headersSent || typeof res?.setHeader !== 'function') return;
    applied = true;
    const ms = Math.max(0, Date.now() - startedAt);
    res.setHeader('X-Response-Time', `${ms}ms`);
    res.setHeader('Server-Timing', `app;dur=${ms}`);
  };
  if (typeof res?.json === 'function') {
    const origJson = res.json.bind(res);
    res.json = (...args) => { apply(); return origJson(...args); };
  }
  if (typeof res?.end === 'function') {
    const origEnd = res.end.bind(res);
    res.end = (...args) => { apply(); return origEnd(...args); };
  }
}

export default async function handler(req, res) {
  await attachJourneyTiming(res);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;
  if (!req.headers.authorization?.startsWith('Bearer ')) return res.status(401).json({ ok: false });
  const event = parseTrainingJourneyEvent(req.body);
  if (!event || !getGameById(event.gameId)) return res.status(400).json({ ok: false });

  try {
    const client = getSupabase();
    const { user, error, status: authStatus } = await getServerUserWithFallback(req, client);
    if (authStatus === 503) return res.status(503).json({ ok: false });
    if (error || !user?.id) return res.status(401).json({ ok: false });
    // Authentication protects this write. Journey analysis groups by the
    // random launch ID and has no need for a persistent player identifier.
    await runTrainingPersistenceQuery(
      () => client.from('training_events').insert({
        event_type: 'training_journey',
        session_id: event.launchId,
        event_data: {
          game_id: event.gameId,
          stage: event.stage,
          viewport: event.viewport,
          ...(event.elapsedMs !== undefined ? { elapsed_ms: event.elapsedMs } : {}),
        },
      }),
      { label: 'TrainingJourney:insert', maxRetries: 0, contentionAttempts: 1 },
    );
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(503).json({ ok: false });
  }
}
