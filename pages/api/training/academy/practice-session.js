/**
 * POST /api/training/academy/practice-session
 * ═══════════════════════════════════════════════════════════════════════════
 * Reviews an end-of-phase practice session (Phases 1 to 4, twenty hands at the
 * Felt Lab practice table) for a signed-in learner. The server re-grades the
 * chosen actions against the scripted pack and files each missed lesson in the
 * learner's Mistake Vault (academy_review_queue), which also feeds the Beginner
 * Leak Radar. No Diamonds: practice is client-played. Guests are graded on the
 * page and never reach this route.
 * Logic and tests: src/lib/academy/phasePracticeVault.server.mjs.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { getServerUserWithFallback } from '../../../../src/lib/serverAuth.js';
import { createClient } from '../../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../../src/lib/apiErrorHandler.js';
import { createPhasePracticeSessionHandler } from '../../../../src/lib/academy/phasePracticeVault.server.mjs';
import { withTiming } from '../../../../src/utils/trainingApiUtils.js';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }
  return _supabase;
}

const handlePracticeSession = createPhasePracticeSessionHandler({
  supabase: getSupabase,
  getUser: getServerUserWithFallback,
  rateLimit: (req, res) => applyRateLimit(req, res, LIMITS.write),
  reportError: reportApiError,
});

export default function practiceSession(req, res) {
  withTiming(res);
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vary', 'Authorization');
  return handlePracticeSession(req, res);
}
