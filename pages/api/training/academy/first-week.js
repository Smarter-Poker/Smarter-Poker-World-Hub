/**
 * GET/POST /api/training/academy/first-week
 * ═══════════════════════════════════════════════════════════════════════════
 * First Week At The Tables: the 7-day graduate plan, its daily hand and session coaching.
 * Logic, rules and tests: src/lib/academy/firstWeekPlan.server.mjs and
 * __tests__/academy-first-week-and-limits.test.mjs.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { getServerUserWithFallback } from '../../../../src/lib/serverAuth.js';
import { createClient } from '../../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../../src/lib/apiErrorHandler.js';
import { safeAward } from '../../../../src/lib/rewards/awardGuard.js';
import { withTiming } from '../../../../src/utils/trainingApiUtils.js';
import { createFirstWeekHandler } from '../../../../src/lib/academy/firstWeekPlan.server.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }
  return _supabase;
}

const handle = createFirstWeekHandler({
  supabase: getSupabase,
  getUser: getServerUserWithFallback,
  rateLimit: (req, res) => applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write),
  awardFn: safeAward,
  reportError: reportApiError,
});

export default function handler(req, res) {
  withTiming(res);
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vary', 'Authorization');
  return handle(req, res);
}
