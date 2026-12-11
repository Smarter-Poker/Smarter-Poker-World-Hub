/**
 * /api/training/academy/rewards
 * ═══════════════════════════════════════════════════════════════════════════
 * The signed-in learner's own Poker Academy Diamond rewards.
 *
 *   GET   every earned reward once, reconciled against the Diamond ledger:
 *         paid, paid with a lost receipt, unpaid (owed), and the totals.
 *   POST  { expectedUserId } collects the earned rewards that are still
 *         unpaid. Each one is retried through award_diamonds_v2 under its own
 *         ledger reference, so nothing is ever paid twice; a refusal at the
 *         daily wallet cap or the per-day limit leaves it earned for later.
 *
 * Nothing here decides an amount: award_diamonds_v2 resolves it from
 * diamond_reward_catalog. See src/lib/academy/academyRewardLedger.server.mjs.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { getServerUserWithFallback } from '../../../../src/lib/serverAuth.js';
import { createClient } from '../../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit.js';
import { withTiming } from '../../../../src/utils/trainingApiUtils.js';
import { reportApiError } from '../../../../src/lib/apiErrorHandler.js';
import { safeAward } from '../../../../src/lib/rewards/awardGuard.js';
import {
  collectUnpaidAcademyRewards,
  loadAcademyRewardLedger,
  summarizeAcademyRewardLedger,
} from '../../../../src/lib/academy/academyRewardLedger.server.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }
  return _supabase;
}

function publicSummary(userId, summary, truncated) {
  return {
    success: true,
    userId,
    earnedCount: summary.earnedCount,
    paidDiamonds: summary.paidDiamonds,
    owedDiamonds: summary.owedDiamonds,
    unpaidCount: summary.unpaidCount,
    receiptRepairsCount: summary.receiptRepairsCount,
    ledgerComplete: !truncated,
    rewards: summary.rewards.map(({ milestoneKey, status, paidDiamonds, owedDiamonds, reason }) =>
      ({ milestoneKey, status, paidDiamonds, owedDiamonds, reason })),
  };
}

export function createAcademyRewardsHandler(deps = {}) {
  return async function handler(req, res) {
    try {
      withTiming(res);
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Vary', 'Authorization');
      if (req.method !== 'GET' && req.method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ success: false, error: 'Method not allowed' });
      }
      const limit = req.method === 'GET' ? LIMITS.read : LIMITS.write;
      if (!(deps.rateLimitFn || applyRateLimit)(req, res, limit)) return;

      const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
      if (!token) return res.status(401).json({ success: false, error: 'Authentication required' });
      const supabase = deps.supabase || getSupabase();
      const { user, error: authError } = await (deps.getUser || getServerUserWithFallback)(req, supabase);
      if (authError || !user?.id) return res.status(401).json({ success: false, error: 'Invalid token' });

      if (req.method === 'POST') {
        const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
        if (body.expectedUserId && body.expectedUserId !== user.id) {
          return res.status(409).json({ success: false, code: 'ACADEMY_READER_ACCOUNT_CHANGED',
            error: 'Reopen your Academy rewards under the current account.' });
        }
        const canAward = deps.serviceRoleConfigured !== undefined
          ? Boolean(deps.serviceRoleConfigured) : Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
        const collected = await collectUnpaidAcademyRewards(supabase, {
          uid: user.id, awardFn: deps.safeAwardFn || safeAward, canAward,
        });
        const ledger = await loadAcademyRewardLedger(supabase, user.id);
        return res.status(200).json({
          ...publicSummary(user.id, summarizeAcademyRewardLedger({ uid: user.id, ...ledger }), ledger.truncated),
          collectedDiamonds: collected.collectedDiamonds,
          stillOwed: collected.stillOwed,
          results: collected.results.map(({ milestoneKey, outcome, diamondsAwarded, awardReason }) =>
            ({ milestoneKey, outcome, diamondsAwarded, awardReason })),
        });
      }

      const ledger = await loadAcademyRewardLedger(supabase, user.id);
      return res.status(200).json(publicSummary(user.id, summarizeAcademyRewardLedger({ uid: user.id, ...ledger }), ledger.truncated));
    } catch (error) {
      try { reportApiError(error, req); } catch (_) {}
      console.warn('[AcademyRewards] Error:', error?.message || error);
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  };
}

export default createAcademyRewardsHandler();
