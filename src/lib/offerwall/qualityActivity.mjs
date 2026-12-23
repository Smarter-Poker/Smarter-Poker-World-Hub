/**
 * First-party Earn Diamonds activity tracking.
 *
 * Production already has public.offerwall_user_activity from the feed
 * Project. This module extends reads and writes for category, click,
 * completion, payout, and time-to-credit. It never records anything a
 * player types inside a partner page or iframe.
 */

import { MIN_ACTIVITY_STARTS, normalizeOfferCategory } from './qualityGate.mjs';
import { median } from './curatedRank.mjs';

const EVENTS = new Set(['start', 'click', 'credit', 'completion', 'reversal', 'screened_out', 'payout']);

function emptyCounts() {
  return {
    started: 0,
    clicked: 0,
    credited: 0,
    completions: 0,
    screened_out: 0,
    reversals: 0,
    payouts: 0,
    durationsMinutes: [],
  };
}

function addEvent(bucket, row) {
  const event = String(row?.event || '');
  if (event === 'start') bucket.started += 1;
  else if (event === 'click') bucket.clicked += 1;
  else if (event === 'credit' || event === 'completion') {
    bucket.credited += 1;
    bucket.completions += 1;
  } else if (event === 'screened_out') bucket.screened_out += 1;
  else if (event === 'reversal') bucket.reversals += 1;
  else if (event === 'payout') bucket.payouts += 1;

  const seconds = Number(row?.duration_seconds);
  if ((event === 'credit' || event === 'completion') && Number.isFinite(seconds) && seconds >= 0) {
    bucket.durationsMinutes.push(seconds / 60);
  }
}

export function summarizeActivityRows(rows, categoryByOfferId = {}) {
  const byOffer = {};
  const byProviderCategory = {};
  for (const row of Array.isArray(rows) ? rows : []) {
    const provider = String(row?.provider || '').trim();
    const offerId = String(row?.offer_id || '').trim();
    const event = String(row?.event || '').trim();
    if (!provider || !offerId || !EVENTS.has(event)) continue;
    const offerKey = `${provider}:${offerId}`;
    if (!byOffer[offerKey]) byOffer[offerKey] = emptyCounts();
    addEvent(byOffer[offerKey], row);

    const category = row?.category || categoryByOfferId[offerKey] || categoryByOfferId[offerId] || '';
    if (!category) continue;
    const categoryKey = `${provider}:${category}`;
    if (!byProviderCategory[categoryKey]) byProviderCategory[categoryKey] = emptyCounts();
    addEvent(byProviderCategory[categoryKey], row);
  }
  for (const bucket of Object.values(byOffer)) {
    bucket.medianMinutes = median(bucket.durationsMinutes);
  }
  return { byOffer, byProviderCategory, minStarts: MIN_ACTIVITY_STARTS };
}

export function activityForOffer(summary, provider, offerId) {
  return summary?.byOffer?.[`${provider}:${offerId}`] || null;
}

export async function loadOfferwallActivity(supabase) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { byOffer: {}, byProviderCategory: {}, minStarts: MIN_ACTIVITY_STARTS };
  }
  try {
    const { data, error } = await supabase
      .from('offerwall_user_activity')
      .select('user_id, provider, offer_id, event, title, category, duration_seconds, created_at');
    if (error || !Array.isArray(data)) {
      const fallback = await supabase
        .from('offerwall_user_activity')
        .select('user_id, provider, offer_id, event, title, created_at');
      if (fallback.error || !Array.isArray(fallback.data)) {
        return { byOffer: {}, byProviderCategory: {}, minStarts: MIN_ACTIVITY_STARTS };
      }
      return summarizeActivityRows(fallback.data);
    }
    return summarizeActivityRows(data);
  } catch {
    return { byOffer: {}, byProviderCategory: {}, minStarts: MIN_ACTIVITY_STARTS };
  }
}

export function attachCategoryActivity(summary, offers, provider) {
  const categoryByOfferId = {};
  for (const offer of Array.isArray(offers) ? offers : []) {
    const id = String(offer?.id || '');
    if (!id) continue;
    categoryByOfferId[`${provider}:${id}`] = normalizeOfferCategory(offer);
  }
  const rebuilt = { byOffer: summary?.byOffer || {}, byProviderCategory: { ...(summary?.byProviderCategory || {}) } };
  for (const [offerKey, counts] of Object.entries(rebuilt.byOffer)) {
    const category = categoryByOfferId[offerKey];
    if (!category) continue;
    const categoryKey = `${provider}:${category}`;
    if (!rebuilt.byProviderCategory[categoryKey]) rebuilt.byProviderCategory[categoryKey] = emptyCounts();
    rebuilt.byProviderCategory[categoryKey].started += counts.started;
    rebuilt.byProviderCategory[categoryKey].credited += counts.credited;
    rebuilt.byProviderCategory[categoryKey].screened_out += counts.screened_out;
    rebuilt.byProviderCategory[categoryKey].reversals += counts.reversals;
  }
  return rebuilt;
}

async function latestStartAt(supabase, { userId, provider, offerId }) {
  try {
    const { data, error } = await supabase
      .from('offerwall_user_activity')
      .select('created_at')
      .eq('user_id', userId)
      .eq('provider', provider)
      .eq('offer_id', offerId)
      .eq('event', 'start')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data?.created_at) return null;
    return data.created_at;
  } catch {
    return null;
  }
}

export async function recordOfferwallActivity(supabase, row) {
  if (!supabase || typeof supabase.from !== 'function') return { ok: false, skipped: true };
  const userId = String(row?.userId || '').trim();
  const provider = String(row?.provider || '').trim();
  const offerId = String(row?.offerId || '').trim();
  const event = String(row?.event || '').trim();
  if (!userId || !provider || !offerId || !EVENTS.has(event)) {
    return { ok: false, skipped: true };
  }

  let durationSeconds = Number(row?.durationSeconds);
  if (!Number.isFinite(durationSeconds) && (event === 'credit' || event === 'completion' || event === 'screened_out')) {
    const startedAt = await latestStartAt(supabase, { userId, provider, offerId });
    if (startedAt) {
      durationSeconds = Math.max(0, Math.round((Date.now() - new Date(startedAt).getTime()) / 1000));
    }
  }

  const payload = {
    user_id: userId,
    provider,
    offer_id: offerId,
    event,
    transaction_id: row.transactionId || null,
    diamonds: Math.trunc(Number(row.diamonds) || 0),
    title: row.title ? String(row.title).slice(0, 200) : null,
    repeatable: Boolean(row.repeatable),
  };
  if (row.category) payload.category = String(row.category).slice(0, 80);
  if (Number.isFinite(durationSeconds)) payload.duration_seconds = Math.trunc(durationSeconds);
  if (row.claimedMinutes) payload.claimed_minutes = Number(row.claimedMinutes);

  try {
    const { error } = await supabase.from('offerwall_user_activity').insert(payload);
    if (error) {
      const retry = await supabase.from('offerwall_user_activity').insert({
        user_id: userId,
        provider,
        offer_id: offerId,
        event: event === 'click' || event === 'completion' || event === 'payout' ? (event === 'click' ? 'start' : 'credit') : event,
        transaction_id: row.transactionId || null,
        diamonds: Math.trunc(Number(row.diamonds) || 0),
        title: row.title ? String(row.title).slice(0, 200) : null,
        repeatable: Boolean(row.repeatable),
      });
      if (retry.error) return { ok: false, error: retry.error.message };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error?.message || 'activity_write_failed' };
  }
}

export function offerIdFromPostback(providerId, query = {}, body = {}) {
  const fields = { ...(query || {}), ...(body && typeof body === 'object' ? body : {}) };
  const keys = ['offer_id', 'offerid', 'of_id', 'oid', 'offerId', 'campaign_id', 'offer'];
  for (const key of keys) {
    const value = fields[key];
    if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
  }
  if (providerId === 'offerwallgg' || providerId === 'rewardtym') return 'wall';
  return '';
}

export function activityEventFromSettle(event, result) {
  if (!event || event.test) return '';
  if (event.kind === 'screenout' || result?.status === 'screened_out') return 'screened_out';
  if (event.kind === 'reversal') return 'reversal';
  if (event.kind === 'credit' && (result?.status === 'credited' || result?.ok)) return 'credit';
  return '';
}
