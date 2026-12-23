/**
 * Smallest Earn Diamonds activity tracking the quality gate needs.
 *
 * Production already has public.offerwall_user_activity from the other
 * Project's installed migrations. Those files are not on main yet, so
 * this module reads and writes that table when it exists and does
 * nothing when it does not. It does not create a second activity table
 * and it does not change settlement.
 */

import { MIN_ACTIVITY_STARTS, normalizeOfferCategory } from './qualityGate.mjs';

const EVENTS = new Set(['start', 'credit', 'reversal', 'screened_out']);

function emptyCounts() {
  return { started: 0, credited: 0, screened_out: 0, reversals: 0 };
}

function addEvent(bucket, event) {
  if (event === 'start') bucket.started += 1;
  else if (event === 'credit') bucket.credited += 1;
  else if (event === 'screened_out') bucket.screened_out += 1;
  else if (event === 'reversal') bucket.reversals += 1;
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
    addEvent(byOffer[offerKey], event);

    const category = categoryByOfferId[offerKey] || categoryByOfferId[offerId] || '';
    if (!category) continue;
    const categoryKey = `${provider}:${category}`;
    if (!byProviderCategory[categoryKey]) byProviderCategory[categoryKey] = emptyCounts();
    addEvent(byProviderCategory[categoryKey], event);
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
      .select('provider, offer_id, event, title');
    if (error || !Array.isArray(data)) {
      return { byOffer: {}, byProviderCategory: {}, minStarts: MIN_ACTIVITY_STARTS };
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

export async function recordOfferwallActivity(supabase, row) {
  if (!supabase || typeof supabase.from !== 'function') return { ok: false, skipped: true };
  const userId = String(row?.userId || '').trim();
  const provider = String(row?.provider || '').trim();
  const offerId = String(row?.offerId || '').trim();
  const event = String(row?.event || '').trim();
  if (!userId || !provider || !offerId || !EVENTS.has(event)) {
    return { ok: false, skipped: true };
  }
  try {
    const { error } = await supabase.from('offerwall_user_activity').insert({
      user_id: userId,
      provider,
      offer_id: offerId,
      event,
      transaction_id: row.transactionId || null,
      diamonds: Math.trunc(Number(row.diamonds) || 0),
      title: row.title ? String(row.title).slice(0, 200) : null,
      repeatable: Boolean(row.repeatable),
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error?.message || 'activity_write_failed' };
  }
}

export function offerIdFromPostback(providerId, query = {}, body = {}) {
  const fields = { ...(query || {}), ...(body && typeof body === 'object' ? body : {}) };
  const keys = ['offer_id', 'offerid', 'of_id', 'oid', 'offerId', 'campaign_id'];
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
