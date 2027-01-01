import { getServiceSupabase } from '../../../../src/lib/apiSupabase';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { saveSuggestion, suggestionInput } from '../../../../src/lib/home-games/gameSuggestion.mjs';

const refusals = {
  duplicate: [409, 'You Already Suggested This Link. It Is Waiting For Review.'],
  reviewed: [409, 'This Link Was Already Reviewed.'],
  full: [429, 'Five Of Your Suggestions Are Waiting. Try Again After They Are Reviewed.'],
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const fail = (code, error) => res.status(code).json({ success: false, error });
  try {
    if (!applyRateLimit(req, res, LIMITS.write)) return;
    if (req.method !== 'POST') return fail(405, 'Method Not Allowed');
    if (!/^Bearer /i.test(req.headers.authorization || '')) return fail(401, 'Sign In');
    const db = getServiceSupabase();
    const auth = await getServerUserWithFallback(req, db);
    if (auth?.unavailable) return fail(503, 'Try Again Later');
    if (!auth?.user?.id) return fail(401, 'Sign In');
    const input = suggestionInput(req.body);
    if (!input) return fail(400, 'Use A Public HTTPS Page Without A Question Mark, Address Or Invite Code, And A US City And State.');
    const outcome = await saveSuggestion(db, auth.user.id, input);
    if (outcome !== 'saved') return fail(...refusals[outcome]);
    return res.status(200).json({ success: true });
  } catch (error) {
    console.warn('[suggest-game]', error?.code || 'Unavailable');
    return fail(503, 'Suggestions Are Unavailable. Try Again Later.');
  }
}
