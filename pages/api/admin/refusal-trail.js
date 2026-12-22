/**
 * GET /api/admin/refusal-trail?account=<uuid>
 * One signed-in player's rate-limit refusals over the last 14 days: which
 * routes refused them, at which cap, in which UTC hour, and when last.
 * RATELIMIT-REFUSALS-NAME-THE-PLAYER-1 (2026-12-21).
 *
 * Who can call it: a verified platform admin (withAdminSecondFactor, default
 * adminSession 'always') or the admin route secret. Read only. The rows hold
 * an account id, an hour, a route with ids removed, a cap and a count; no
 * address, token, page or request body. They are written only for a caller
 * whose sign-in token was proven by its signature and are removed after 14
 * days by the recording function (migration 20261222161145).
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import {
  REFUSAL_TRAIL_DAYS, TRAIL_MAX_ROWS, lookBackStart, summarizeRefusalTrail, trailAccount,
} from '../../../src/lib/rateLimitHealth.mjs';

export function createRefusalTrailHandler(deps = {}) {
  const env = deps.env || process.env;
  const makeClient = deps.createClient || createClient;
  const rateLimit = deps.rateLimit || applyRateLimit;
  const now = deps.now || (() => new Date());

  return async function refusalTrail(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ error: 'Method not allowed' });
    }
    if (!rateLimit(req, res, LIMITS.read)) return undefined;
    const account = trailAccount(req.query?.account);
    if (!account) return res.status(400).json({ error: 'An account id is required' });
    const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!url || !key) return res.status(503).json({ error: 'The refusal record is unavailable' });
    try {
      const client = makeClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data, error } = await client.from('api_rate_limit_account_refusals')
        .select('hour, route, cap, refusals, last_refused_at')
        .eq('account_id', account)
        .gte('hour', lookBackStart(now(), REFUSAL_TRAIL_DAYS))
        .order('hour', { ascending: false })
        .limit(TRAIL_MAX_ROWS);
      if (error) return res.status(503).json({ error: 'The refusal record is unavailable' });
      return res.status(200).json({ success: true, ...summarizeRefusalTrail(account, data), capped: (data || []).length >= TRAIL_MAX_ROWS });
    } catch (error) {
      try { reportApiError(error, req, { tags: { route: '/api/admin/refusal-trail' } }); } catch { /* keep the original failure */ }
      if (!res.headersSent) return res.status(503).json({ error: 'The refusal record is unavailable' });
      return undefined;
    }
  };
}

export default withAdminSecondFactor(createRefusalTrailHandler());
