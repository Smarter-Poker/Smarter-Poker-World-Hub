import { getServerUserWithFallback } from '../../../src/lib/serverAuth.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { WELCOME_STEPS } from '../../../src/lib/welcomeProgress.mjs';

export const config = { api: { bodyParser: { sizeLimit: '1kb' } } };

// GET: the first-screen steps the caller's own account has reached.
// POST { step }: the caller reached a step. The first time is kept; repeats
// change nothing. The account comes from the session, never from the request.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (req.method === 'GET' && !applyRateLimit(req, res, LIMITS.read)) return;
  // A count the page never waits on: past the cap it is sampled, never refused.
  if (req.method === 'POST' && !applyRateLimit(req, res, { ...LIMITS.write, sampled: true })) return;
  const step = req.body?.step;
  if (req.method === 'POST' && (!WELCOME_STEPS.includes(step) || Object.keys(req.body).length !== 1)) {
    return res.status(400).json({ error: 'Unknown Step' });
  }
  try {
    const db = getServiceSupabase();
    const session = await getServerUserWithFallback(req, db);
    if (session.error || !session.user?.id || session.user.role !== 'authenticated') {
      return res.status(session.status === 503 ? 503 : 401).json({ error: 'Please Sign In' });
    }
    if (req.method === 'POST') {
      const { error } = await db.from('welcome_flow_steps')
        .upsert({ user_id: session.user.id, step }, { onConflict: 'user_id,step', ignoreDuplicates: true });
      return error ? res.status(503).json({ error: 'Not Recorded' }) : res.status(200).json({ ok: true });
    }
    const { data, error } = await db.from('welcome_flow_steps').select('step').eq('user_id', session.user.id);
    return error ? res.status(503).json({ error: 'Not Available' }) : res.status(200).json({ steps: data.map((row) => row.step) });
  } catch {
    return res.status(503).json({ error: 'Not Available' });
  }
}
