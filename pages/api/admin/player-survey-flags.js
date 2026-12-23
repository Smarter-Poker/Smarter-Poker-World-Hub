import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  const proof = req.adminSecondFactor;
  if (proof?.kind !== 'mfa' || !proof.userId) return res.status(403).end();
  if (!applyRateLimit(req, res, { max: 30, windowMs: 60000, scope: 'player-survey-flags' })) return;
  try {
    const db = getServiceSupabase();
    const { data, error } = await db
      .from('player_profile_survey')
      .select('user_id, status, quality_score, quality_flags, quality_passed, flagged_for_review, attempt_count, rewarded_at, completed_at, updated_at')
      .eq('flagged_for_review', true)
      .order('updated_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    return res.status(200).json({ rows: data || [] });
  } catch {
    return res.status(503).json({ error: 'Flagged Surveys Unavailable' });
  }
}

export default withAdminSecondFactor(handler, { secondFactor: 'all', machine: [] });
