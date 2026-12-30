import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { contactOperation } from '../../../src/lib/poker-near-me/organizerContactServer.mjs';

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ success: false, error: 'Method not allowed.' });
  }
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;
  try {
    const result = await contactOperation(getServiceSupabase(), req.adminSecondFactor?.userId,
      req.method, req.method === 'GET' ? req.query : req.body);
    return res.status(result.status).json(result.body);
  } catch {
    return res.status(503).json({ success: false, error: 'Check saved contacts before retrying.' });
  }
}

export default withAdminSecondFactor(handler, { secondFactor: 'all', machine: [] });
