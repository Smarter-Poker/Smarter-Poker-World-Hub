/**
 * GET /api/admin/rate-limit-health
 * Every route the limiter refused or nearly refused in the last 7 days: its
 * caps, refusals, counters that reached 80% of a cap ("came close"), and who
 * the cap is sized for where a budget file states it. RATELIMIT-NEAR-MISS-1
 * (2026-12-21).
 *
 * Who can call it: a verified platform admin (withAdminSecondFactor, default
 * adminSession 'always') or the admin route secret. Read only. Neither table it
 * reads holds an account, address or token.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { HEALTH_DAYS, HEALTH_MAX_ROWS, buildRateLimitHealth, lookBackStart } from '../../../src/lib/rateLimitHealth.mjs';

export function createRateLimitHealthHandler(deps = {}) {
  const env = deps.env || process.env;
  const makeClient = deps.createClient || createClient;
  const rateLimit = deps.rateLimit || applyRateLimit;
  const now = deps.now || (() => new Date());

  return async function rateLimitHealth(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ error: 'Method not allowed' });
    }
    if (!rateLimit(req, res, LIMITS.read)) return undefined;
    const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!url || !key) return res.status(503).json({ error: 'The refusal record is unavailable' });
    try {
      const client = makeClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
      const since = lookBackStart(now(), HEALTH_DAYS).slice(0, 10);
      const [refused, close] = await Promise.all([
        client.from('api_rate_limit_refusals').select('route, cap, refusals').gte('day', since).limit(HEALTH_MAX_ROWS),
        client.from('api_rate_limit_near_misses').select('route, cap, near_misses').gte('day', since).limit(HEALTH_MAX_ROWS),
      ]);
      // A table that cannot be read is said so, never shown as a quiet week.
      if (refused.error || close.error) return res.status(503).json({ error: 'The refusal record is unavailable' });
      return res.status(200).json({
        success: true,
        since,
        ...buildRateLimitHealth({ refusals: refused.data, nearMisses: close.data, days: HEALTH_DAYS }),
        capped: (refused.data || []).length >= HEALTH_MAX_ROWS || (close.data || []).length >= HEALTH_MAX_ROWS,
      });
    } catch (error) {
      try { reportApiError(error, req, { tags: { route: '/api/admin/rate-limit-health' } }); } catch { /* keep the original failure */ }
      if (!res.headersSent) return res.status(503).json({ error: 'The refusal record is unavailable' });
      return undefined;
    }
  };
}

export default withAdminSecondFactor(createRateLimitHealthHandler());
