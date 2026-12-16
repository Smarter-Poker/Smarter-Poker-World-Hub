/**
 * GET/POST /api/training/academy/placement-test
 * ═══════════════════════════════════════════════════════════════════════════
 * The Poker Academy placement test: ten beginner questions, offered once to a
 * learner who has not started. Delivery strips the answer key; grading and
 * lesson credit happen only on the server. Logic, credit rules and reward
 * rules: src/lib/academy/placementTest.server.mjs and
 * src/content/academy/placementTest.server.mjs.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { getServerUserWithFallback } from '../../../../src/lib/serverAuth.js';
import { createClient } from '../../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../../src/lib/apiErrorHandler.js';
import { withTiming } from '../../../../src/utils/trainingApiUtils.js';
import { assessmentAttemptSecret } from '../../../../src/lib/academy/assessmentAttempt.server.mjs';
import { createPlacementTestHandler } from '../../../../src/lib/academy/placementTest.server.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }
  return _supabase;
}

const handlePlacementTest = createPlacementTestHandler({
  supabase: getSupabase,
  getUser: getServerUserWithFallback,
  rateLimit: (req, res) => applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write),
  attemptSecret: assessmentAttemptSecret(),
  reportError: reportApiError,
});

export default function placementTest(req, res) {
  withTiming(res);
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vary', 'Authorization');
  return handlePlacementTest(req, res);
}
