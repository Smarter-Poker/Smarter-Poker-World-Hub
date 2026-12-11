/**
 * Owner emergency money freeze - GET /api/emergency/money-freeze (status)
 *                                POST /api/emergency/money-freeze { action: 'open' | 'clear', reason }
 *
 * The incident runbook's step A (Club Arena docs/security/INCIDENT-RUNBOOK.md).
 * Opening the freeze makes fn_platform_frozen() true, so every guard that
 * already refuses money and seat writes during a maintenance break refuses
 * them now, until an owner clears it. The database decides; this route is a
 * door to it with three locks, each of which refuses on its own:
 *
 *   1. withAdminSecondFactor: a verified platform-admin session on every
 *      method, and a valid second-factor proof on POST. No machine credential
 *      is accepted (`machine: []`): a cron secret cannot freeze the platform.
 *   2. The RPC runs with the CALLER'S OWN JWT (never the service role), so
 *      fn_ca_emergency_money_freeze_open / _clear see auth.uid() and refuse
 *      anyone whose profile is not role 'god' (owner only).
 *   3. A reason of at least ten characters, written into the freeze row and
 *      the critical financial_alerts row the function raises.
 *
 * An RPC error is not a refusal and not a success: the route answers 503
 * "outcome unknown, read the status before retrying" (the freeze is
 * idempotent, so a retry after reading is safe).
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';

function bearer(req) {
  const raw = req?.headers?.authorization;
  const header = Array.isArray(raw) ? raw[0] : raw;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

/** A Supabase client that carries the caller's own session, so the database sees who is asking. */
export async function callerClient(accessToken, env = process.env) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || '';
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  if (!url || !anonKey || !accessToken) return null;
  // Loaded on use, the way adminSecondFactor.js loads it: the route module
  // stays importable by the node:test suite without the vendored client.
  const { createClient } = await import('../../../src/lib/supabaseServerClient.js');
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

const REFUSAL_STATUS = Object.freeze({ not_owner: 403, reason_too_short: 400, not_open: 409 });

export function makeMoneyFreezeHandler({ clientFor = callerClient } = {}) {
  return async function moneyFreezeHandler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const method = String(req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }
    const client = await clientFor(bearer(req));
    if (!client) return res.status(401).json({ success: false, error: 'Owner Session Required' });

    if (method === 'GET') {
      const { data, error } = await client.rpc('fn_ca_emergency_money_freeze_active');
      if (error || typeof data !== 'boolean') {
        return res.status(503).json({ success: false, error: 'Freeze State Could Not Be Read' });
      }
      return res.status(200).json({ success: true, active: data });
    }

    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const action = body.action;
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (action !== 'open' && action !== 'clear') {
      return res.status(400).json({ success: false, error: 'Action Must Be Open Or Clear' });
    }
    if (reason.length < 10 || reason.length > 500) {
      return res.status(400).json({ success: false, error: 'A Reason Of 10 To 500 Characters Is Required' });
    }
    const fn = action === 'open' ? 'fn_ca_emergency_money_freeze_open' : 'fn_ca_emergency_money_freeze_clear';
    const { data, error } = await client.rpc(fn, { p_reason: reason });
    if (error || !data || typeof data !== 'object') {
      return res.status(503).json({
        success: false,
        error: 'Outcome Unknown. Read The Freeze Status Before Trying Again',
      });
    }
    if (data.ok !== true) {
      const status = REFUSAL_STATUS[data.refused_reason] || 409;
      return res.status(status).json({ success: false, refused_reason: data.refused_reason || 'refused' });
    }
    return res.status(200).json({ success: true, action, result: data });
  };
}

export default withAdminSecondFactor(makeMoneyFreezeHandler(), { machine: [] });
