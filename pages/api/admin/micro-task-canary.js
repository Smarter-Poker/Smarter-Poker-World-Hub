/**
 * POST /api/admin/micro-task-canary
 * Operator canary for the enabled partner postbacks: each one refuses an
 * unsigned and a tampered call, accepts a correctly signed one, and its
 * published route answers an unsigned request with that partner's refusal.
 * Credits nothing and writes nothing.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { enabledProviders } from '../../../src/lib/offerwall/providers.mjs';
import { runLivePostbackCanary } from '../../../src/lib/offerwall/postbackCanary.mjs';

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  const report = await runLivePostbackCanary(enabledProviders(process.env), process.env);
  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({ ...report, checkedAt: new Date().toISOString() });
}

export default withAdminSecondFactor(handler);
