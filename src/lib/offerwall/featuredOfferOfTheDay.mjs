/**
 * Featured offer of the day. The engine picks one high-payout, high-quality
 * screened offer for each Chicago day. The Player Survey stays above it while
 * that survey is incomplete. The bonus is first-party, 25 Diamonds, paid once
 * when the partner confirms that day's featured offer. Holds and caps stay.
 */
import { publishableTask } from './campaignScreen.mjs';
import { isWellRated, publishedPayout } from './bigOfferAlerts.mjs';
import { chicagoDay } from './streakBonus.mjs';
import { holdDaysFor } from './holdPolicy.mjs';

export const FEATURED_DAY_BONUS_DIAMONDS = 25;
export const FEATURED_DAY_MIN_PAYOUT = 500;
export const FEATURED_BONUS_KEY = 'micro_task_featured_day';

export function featuredDayBonusDiamonds(payoutDiamonds) {
  const payout = Math.max(0, Math.floor(Number(payoutDiamonds) || 0));
  if (payout < 1) return 0;
  if (holdDaysFor(payout + FEATURED_DAY_BONUS_DIAMONDS) > 0 && payout < 5000) {
    return FEATURED_DAY_BONUS_DIAMONDS;
  }
  return FEATURED_DAY_BONUS_DIAMONDS;
}

export function isFeaturedDayCandidate(row, { ratingInfo = null } = {}) {
  if (!row || !publishableTask(row)) return false;
  if (publishedPayout(row) < FEATURED_DAY_MIN_PAYOUT) return false;
  return isWellRated(row, ratingInfo);
}

export function pickFeaturedOfferOfTheDay(rows, { ratings = new Map(), now = Date.now() } = {}) {
  const eligible = (Array.isArray(rows) ? rows : [])
    .filter((row) => isFeaturedDayCandidate(row, {
      ratingInfo: ratings.get(String(row.id || `${row.provider}:${row.offer_id}`)),
    }))
    .sort((a, b) => publishedPayout(b) - publishedPayout(a) || String(a.id).localeCompare(String(b.id)));
  const pick = eligible[0] || null;
  if (!pick) return null;
  return {
    day: chicagoDay(now),
    offerKey: String(pick.id),
    bonusDiamonds: FEATURED_DAY_BONUS_DIAMONDS,
    payoutDiamonds: publishedPayout(pick),
  };
}

export async function readFeaturedDay(supabase, now = Date.now()) {
  if (typeof supabase?.from !== 'function') return null;
  const day = chicagoDay(now);
  try {
    const { data, error } = await supabase
      .from('micro_task_featured_days')
      .select('day, offer_key, bonus_diamonds, picked_at')
      .eq('day', day)
      .maybeSingle();
    if (error || !data) return null;
    return data;
  } catch {
    return null;
  }
}

export async function ensureFeaturedOfferOfTheDay(supabase, { catalogRows = [], ratings = new Map(), now = Date.now() } = {}) {
  const existing = await readFeaturedDay(supabase, now);
  if (existing?.offer_key) return existing;
  const pick = pickFeaturedOfferOfTheDay(catalogRows, { ratings, now });
  if (!pick || typeof supabase?.from !== 'function') return pick;
  try {
    const { error } = await supabase.from('micro_task_featured_days').upsert({
      day: pick.day,
      offer_key: pick.offerKey,
      bonus_diamonds: pick.bonusDiamonds,
    }, { onConflict: 'day' });
    if (error && error.code !== '23505') return pick;
    return (await readFeaturedDay(supabase, now)) || {
      day: pick.day, offer_key: pick.offerKey, bonus_diamonds: pick.bonusDiamonds,
    };
  } catch {
    return pick;
  }
}

export async function payFeaturedDayBonus(supabase, { userId, offerKey, now = Date.now() } = {}) {
  if (!userId || !offerKey || typeof supabase?.from !== 'function') return { paid: false };
  const featured = await readFeaturedDay(supabase, now);
  if (!featured || String(featured.offer_key) !== String(offerKey)) return { paid: false, reason: 'not_featured' };
  const day = chicagoDay(now);
  const reference = `${FEATURED_BONUS_KEY}:${userId}:${day}`;
  try {
    const { data: award, error } = await supabase.rpc('add_diamonds_to_balance', {
      p_user_id: userId,
      p_amount: FEATURED_DAY_BONUS_DIAMONDS,
      p_type: 'featured_bonus',
      p_description: 'Featured Micro Task Of The Day Bonus',
      p_reference_id: reference,
      p_counterparty_id: null,
    });
    if (error) return { paid: false, reason: error.message };
    if (award?.success === false || award?.error) return { paid: false, reason: award?.error || award?.reason || 'not_paid' };
    const diamonds = FEATURED_DAY_BONUS_DIAMONDS;
    await supabase.from('offerwall_ledger').insert({
      user_id: userId,
      provider: 'smarterpoker',
      transaction_id: reference,
      kind: 'featured_bonus',
      status: 'credited',
      diamonds,
      payout_usd: 0,
      raw_payload: { offer_key: offerKey, day },
    });
    return { paid: true, diamonds };
  } catch (error) {
    return { paid: false, reason: error?.message || 'featured_bonus_failed' };
  }
}
