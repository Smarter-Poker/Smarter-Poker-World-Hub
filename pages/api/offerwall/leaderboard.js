/**
 * GET /api/offerwall/leaderboard
 * Weekly Micro Task top earners. Username and Diamonds only.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { loadWeeklyEarnLeaderboard } from '../../../src/lib/offerwall/weeklyEarnLeaderboard.mjs';
import { loadEarnConsent } from '../../../src/lib/offerwall/earnConsent.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/leaderboard'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;
  const [board, consent] = await Promise.all([
    loadWeeklyEarnLeaderboard(supabase),
    loadEarnConsent(supabase, userId),
  ]);
  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({
    weekStart: board.weekStart,
    entries: board.entries,
    known: board.known,
    optedOut: consent?.leaderboardOptOut === true,
  });
}
