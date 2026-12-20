import { getServerUserWithFallback } from '../../../src/lib/serverAuth.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';

export const config = { api: { bodyParser: { sizeLimit: '1kb' } } };
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }
  if (!applyRateLimit(req, res, { max: 40, windowMs: 60000, scope: 'onboarding-clicks' })) return;
  const { messageId, action } = req.body || {};
  if (typeof messageId !== 'string' || !idPattern.test(messageId) ||
    !['verify', 'spin', 'rewards', 'help'].includes(action) || Object.keys(req.body).length !== 2) {
    return res.status(400).end();
  }
  try {
    const db = getServiceSupabase();
    const session = await getServerUserWithFallback(req, db);
    if (!session.user?.id) return res.status(session.status === 503 ? 503 : 401).end();
    const { data, error } = await db.rpc('record_arena_onboarding_click', {
      p_player: session.user.id, p_message: messageId, p_action: action,
    });
    if (error) return res.status(503).end();
    return res.status(data === true ? 204 : 404).end();
  } catch {
    return res.status(503).end();
  }
}
