import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { auditOperatorAction } from '../../../src/lib/horses/operatorAudit.js';
import { HUB_SWITCHES, switchedOff } from '../../../src/lib/hub/switches.mjs';

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization, Cookie');
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).end();
  }
  const proof = req.adminSecondFactor;
  if (proof?.kind !== 'mfa' || !proof.userId) return res.status(403).end();
  if (!applyRateLimit(req, res, { max: 30, windowMs: 60000, scope: 'hub-switches-admin' })) return;
  try {
    const db = getServiceSupabase();
    if (req.method === 'POST') {
      const { feature, enabled } = req.body && typeof req.body === 'object' ? req.body : {};
      if (!HUB_SWITCHES.some(item => item.id === feature) || typeof enabled !== 'boolean') {
        return res.status(400).json({ error: 'Invalid Switch' });
      }
      const { error } = await db.from('hub_feature_switches')
        .upsert({ feature, enabled, updated_at: new Date().toISOString(), updated_by: proof.userId });
      if (error) throw error;
      await auditOperatorAction({ db, user: { id: proof.userId } }, req, {
        action: 'hub.switch', targetType: 'hub_feature', targetId: feature, after: { enabled },
      });
    }
    const { data, error } = await db.from('hub_feature_switches').select('feature,enabled');
    if (error) throw error;
    const off = switchedOff(data);
    return res.status(200).json({ switches: HUB_SWITCHES.map(item => ({ ...item, enabled: !off.includes(item.id) })) });
  } catch {
    return res.status(503).json({ error: 'Switches Unavailable' });
  }
}

export default withAdminSecondFactor(handler, { secondFactor: 'all', machine: [] });
