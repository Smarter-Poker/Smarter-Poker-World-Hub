import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { auditOperatorAction } from '../../../src/lib/horses/operatorAudit.js';
import { onboardingSummary } from '../../../src/lib/admin/arenaOnboarding.mjs';

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization, Cookie');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }
  const proof = req.adminSecondFactor;
  if (proof?.kind !== 'mfa' || !proof.userId) return res.status(403).end();
  if (!applyRateLimit(req, res, { max: 15, windowMs: 60000, scope: 'arena-onboarding' })) return;
  const { days, query = '' } = req.body || {};
  if (![7, 30].includes(days) || typeof query !== 'string' || query.length > 64) {
    return res.status(400).json({ error: 'Invalid Filter' });
  }
  const search = query.trim();
  try {
    const db = getServiceSupabase();
    const { data, error } = await db.rpc('arena_onboarding_report', {
      p_days: days, p_screen_name: search || null,
    });
    if (error || !Array.isArray(data?.players)) throw new Error('Report Unavailable');
    if (search) {
      const audit = await auditOperatorAction({ db, user: { id: proof.userId } }, req, {
        action: 'onboarding.lookup', targetType: 'arena_onboarding',
        details: { matched: data.players.length === 1 },
      });
      if (!audit?.ok) return res.status(503).json({ error: 'Audit Unavailable' });
      return res.status(200).json({ now: data.now, player: data.players.length === 1 ? data.players[0] : null });
    }
    return res.status(200).json(onboardingSummary(data));
  } catch {
    return res.status(503).json({ error: 'Report Unavailable' });
  }
}

export default withAdminSecondFactor(handler, { secondFactor: 'all', machine: [] });
