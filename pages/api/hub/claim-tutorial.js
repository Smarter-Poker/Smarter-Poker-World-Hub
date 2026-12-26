import { getServerUserWithFallback } from '../../../src/lib/serverAuth.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';

export const config = { api: { bodyParser: { sizeLimit: '1kb' } } };

// One POST per automatic entry. Manual replay never spends an admission.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;
  const world = req.body?.world;
  if (world !== 'poker' || Object.keys(req.body).length !== 1) {
    return res.status(400).end();
  }

  try {
    const db = getServiceSupabase();
    const session = await getServerUserWithFallback(req, db);
    if (session.error || !session.user?.id || session.user.role !== 'authenticated') {
      return res.status(session.status === 503 ? 503 : 401).end();
    }

    // Switched off, nobody's first visit is spent: it plays once it is back on.
    const { data: tour } = await db.from('hub_feature_switches').select('enabled').eq('feature', 'tour').maybeSingle();
    if (tour?.enabled === false) return res.status(503).end();

    const { data, error } = await db.rpc('claim_hub_tutorial', {
      p_user_id: session.user.id,
      p_world: world,
    });
    if (error || typeof data !== 'boolean') return res.status(503).end();
    // The one place every tutorial start passes, whichever page opened it. A count is
    // never worth the tutorial: a failure here is only a lost count.
    if (data) {
      await Promise.resolve(db.from('welcome_flow_steps')
        .upsert({ user_id: session.user.id, step: 'tutorial' }, { onConflict: 'user_id,step', ignoreDuplicates: true })).catch(() => {});
    }
    return res.status(200).json({ admitted: data });
  } catch {
    return res.status(503).end();
  }
}
