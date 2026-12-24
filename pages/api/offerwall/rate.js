/**
 * POST /api/offerwall/rate
 * Lets a signed-in player submit or update a 1-5 star rating for a micro task,
 * persisted in `public.micro_task_player_ratings` and immediately reflected in
 * the offer's live player-results rating.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';
import { clearOfferFeedCache } from '../../../src/lib/offerwall/feed/aggregate.mjs';
import {
  buildPlayerRatingSignalsMap,
  computeMicroTaskRating,
} from '../../../src/lib/offerwall/ratings.mjs';

function cleanOfferId(provider, rawOfferId) {
  const text = String(rawOfferId || '').trim();
  if (!text) return '';
  return provider && text.toLowerCase().startsWith(`${provider}:`)
    ? text.slice(provider.length + 1).trim()
    : text;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  let supabase;
  try {
    supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      requireServiceRoleKey('offerwall/rate'),
    );
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;

  const stableId = stableOfferwallUserId(userId);
  if (!stableId) {
    return res.status(400).json({ error: 'Invalid user account' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const provider = String(body.provider || '').trim().toLowerCase().slice(0, 64);
  const rawOfferId = cleanOfferId(provider, body.offerId || body.offer_id || body.id);
  const ratingNum = Number(body.rating);

  if (!provider || !rawOfferId) {
    return res.status(400).json({ error: 'Missing provider or offerId' });
  }
  if (!Number.isFinite(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    return res.status(400).json({ error: 'Rating must be between 1 and 5 stars' });
  }

  const roundedRating = Math.round(ratingNum * 2) / 2; // 0.5-star increments
  const offerKey = `${provider}:${rawOfferId}`.toLowerCase();

  const { error: upsertErr } = await supabase
    .from('micro_task_player_ratings')
    .upsert(
      {
        offer_key: offerKey,
        provider,
        offer_id: rawOfferId,
        user_id: stableId,
        rating: roundedRating,
        source: 'player_review',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'offer_key,user_id' },
    );

  if (upsertErr) {
    return res.status(500).json({ error: 'Could Not Save Rating Right Now' });
  }

  // Recompute blended rating for this offer immediately.
  const [{ data: ratingRows }, { data: outcomeRows }] = await Promise.all([
    supabase
      .from('micro_task_player_ratings')
      .select('offer_key, rating')
      .eq('offer_key', offerKey)
      .limit(2000),
    supabase
      .from('offerwall_user_activity')
      .select('provider, offer_id, event')
      .eq('provider', provider)
      .eq('offer_id', rawOfferId)
      .in('event', ['credit', 'screenout', 'reversal'])
      .limit(2000),
  ]);

  const signalsMap = buildPlayerRatingSignalsMap({
    ratingRows: ratingRows || [],
    outcomeRows: outcomeRows || [],
  });
  const computed = computeMicroTaskRating(
    { id: offerKey, provider, offerId: rawOfferId },
    signalsMap.get(offerKey) || null,
  );

  clearOfferFeedCache();

  return res.status(200).json({
    ok: true,
    offerKey,
    userRating: roundedRating,
    rating: computed.rating,
    ratingCount: computed.ratingCount,
    playerRatingsCount: computed.playerRatingsCount,
  });
}
