/**
 * POST /api/offerwall/rate
 * Lets a signed-in player submit or update a 1-5 star rating for a micro task,
 * persisted in `public.micro_task_player_ratings`, and answers with the average
 * of the real player ratings. Only a player who opened or finished the task can
 * rate it.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';
import { clearOfferFeedCache } from '../../../src/lib/offerwall/feed/aggregate.mjs';
import { clearSharedFeedCaches } from '../../../src/lib/offerwall/feedIntelligence.mjs';
import { buildPlayerRatings, playerRatingOf } from '../../../src/lib/offerwall/ratings.mjs';
import { SURVEY_FEATURED_ID, SURVEY_PROVIDER } from '../../../src/lib/playerSurvey/constants.mjs';

const TOOK_PART_EVENTS = ['start', 'click', 'credit', 'completion', 'screened_out', 'payout', 'reversal'];

function isPlayerSurveyRef(provider, offerId) {
  return (provider === SURVEY_PROVIDER && offerId === SURVEY_FEATURED_ID)
    || (provider === 'smarter' && offerId === 'player_profile_survey');
}

/** True when this player opened or finished the task. Throws when that cannot be read. */
async function tookPart(supabase, { userId, provider, offerId }) {
  const isSurvey = isPlayerSurveyRef(provider, offerId);
  const query = isSurvey
    ? supabase.from('player_profile_survey').select('user_id').eq('user_id', userId)
    : supabase
      .from('offerwall_user_activity')
      .select('id')
      .eq('user_id', userId)
      .eq('provider', provider)
      // in-list: the two forms one offer id is stored in
      .in('offer_id', [offerId, `${provider}:${offerId}`])
      // in-list: bounded by the fixed TOOK_PART_EVENTS
      .in('event', TOOK_PART_EVENTS);
  const { data, error } = await query.limit(1);
  if (error) throw new Error(error.message);
  return Array.isArray(data) && data.length > 0;
}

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
  const inputProvider = String(body.provider || '').trim().toLowerCase().slice(0, 64);
  const inputOfferId = cleanOfferId(inputProvider, body.offerId || body.offer_id || body.id);
  const thumbRating = body.thumb === 'up' ? 5 : body.thumb === 'down' ? 1 : null;
  const ratingNum = thumbRating !== null ? thumbRating : Number(body.rating);

  if (!inputProvider || !inputOfferId) {
    return res.status(400).json({ error: 'Missing provider or offerId' });
  }
  if (!Number.isFinite(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    return res.status(400).json({ error: 'Rating must be between 1 and 5 stars' });
  }

  const isLegacySurvey = inputProvider === 'smarter' && inputOfferId === 'player_profile_survey';
  const provider = isLegacySurvey ? SURVEY_PROVIDER : inputProvider;
  const rawOfferId = isLegacySurvey ? SURVEY_FEATURED_ID : inputOfferId;

  const roundedRating = Math.round(ratingNum * 2) / 2; // 0.5-star increments
  const offerKey = `${provider}:${rawOfferId}`.toLowerCase();

  let mayRate;
  try {
    mayRate = await tookPart(supabase, { userId: stableId, provider, offerId: rawOfferId });
  } catch (error) {
    console.warn('[offerwall/rate] activity unreadable', error?.message || error);
    return res.status(503).json({ error: 'Could Not Save Rating Right Now' });
  }
  if (!mayRate) {
    return res.status(403).json({ error: 'Start This Micro Task Before You Rate It.' });
  }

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

  const { data: ratingRows, error: readErr } = await supabase
    .from('micro_task_player_ratings')
    .select('offer_key, rating, source')
    .eq('offer_key', offerKey)
    .limit(2000);
  // The rating is saved. When the average cannot be read it is left out of the
  // answer, so the page keeps the one it has.
  const average = readErr ? {} : playerRatingOf(buildPlayerRatings(ratingRows).get(offerKey));

  clearSharedFeedCaches();
  clearOfferFeedCache();

  return res.status(200).json({
    ok: true,
    offerKey,
    userRating: roundedRating,
    userThumb: roundedRating >= 4 ? 'up' : roundedRating <= 2 ? 'down' : null,
    ...average,
  });
}
