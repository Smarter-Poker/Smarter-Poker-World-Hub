/**
 * Per-user Earn Diamonds activity.
 *
 * Production has public.offerwall_user_activity with RLS. This helper records
 * clicks, starts, credited postbacks, completions, reversals, screened_out,
 * payout, and missing_claim rows with full category, claimed_minutes,
 * listed_diamonds, title, and repeatable metadata, then hides a one-time offer
 * the same player already finished. Repeatable offers and wall tiles stay visible.
 */

const EVENTS = new Set([
  'view',
  'start',
  'click',
  'credit',
  'completion',
  'reversal',
  'screened_out',
  'payout',
  'missing_claim',
]);

const OFFER_ID_KEYS = [
  'offerId',
  'offer_id',
  'offerid',
  'of_id',
  'oid',
  'campaign_id',
  'lt_campaign_id',
  'survey_id',
];

export function offerIdFromPostback(providerId, query = {}, body = {}, fallback = '') {
  const fields = { ...(query || {}), ...(body && typeof body === 'object' ? body : {}) };
  for (const key of OFFER_ID_KEYS) {
    const value = fields[key];
    if (value !== undefined && value !== null && String(value).trim()) {
      return String(value).trim();
    }
  }
  const extra = String(fallback || '').trim();
  if (extra) return extra;
  if (providerId) return 'wall';
  return '';
}

/** The player finished the task in each of these, whatever it paid. */
const FINISHED_CREDIT_STATUSES = new Set(['credited', 'held', 'daily_cap', 'below_one_diamond', 'duplicate']);

/** What the settlement credited. A repeat credits nothing new and keeps the amount of the call. */
export function activityDiamonds(event, result) {
  return Math.trunc(Number(result?.status === 'duplicate' ? event?.diamonds : result?.diamonds) || 0);
}

export function activityEventFromSettle(event, result) {
  if (!event || event.test || event.kind === 'pending' || event.kind === 'test') return '';
  const status = String(result?.status || '');
  if (event.kind === 'screenout' || status === 'screened_out') return 'screened_out';
  if (event.kind === 'reversal' && (status === 'reversed' || status === 'duplicate')) return 'reversal';
  if (event.kind === 'credit' && FINISHED_CREDIT_STATUSES.has(status)) {
    return 'credit';
  }
  return '';
}

function offerKey(offer) {
  const provider = String(offer?.provider || '').trim();
  const rawId = String(offer?.offerId || offer?.id || '').trim();
  const id = rawId.startsWith(`${provider}:`) ? rawId.slice(provider.length + 1) : rawId;
  return { provider, offerId: id };
}

function rowOfferId(row) {
  return String(row?.offer_id || row?.offerId || '').trim();
}

export function normalizeListedDiamonds(row, event) {
  const candidates = [
    row?.listedDiamonds,
    row?.listed_diamonds,
    row?.payoutDiamonds,
    row?.payout_diamonds,
    (event === 'start' || event === 'click') ? row?.diamonds : null,
  ];
  for (const value of candidates) {
    const num = Number(value);
    if (Number.isFinite(num) && num > 0) return Math.trunc(num);
  }
  return null;
}

export function normalizeClaimedMinutes(row) {
  const candidates = [
    row?.claimedMinutes,
    row?.claimed_minutes,
    row?.estimatedMinutes,
    row?.minutes,
  ];
  for (const value of candidates) {
    if (value === null || value === undefined || value === '') continue;
    const num = Number(value);
    if (Number.isFinite(num) && num > 0) return Number(num.toFixed(2));
  }
  return null;
}

export function hideCompletedOneTimeOffers(offers, activityRows, userId) {
  const uid = String(userId || '').trim();
  const completed = new Set();
  const reversed = new Set();
  for (const row of Array.isArray(activityRows) ? activityRows : []) {
    if (uid && String(row?.user_id || row?.userId || '') !== uid) continue;
    const provider = String(row?.provider || '').trim();
    const offerId = rowOfferId(row);
    if (!provider || !offerId) continue;
    const key = `${provider}:${offerId}`;
    if (row.event === 'credit' || row.event === 'completion') {
      completed.add(key);
      reversed.delete(key);
    }
    if (row.event === 'reversal') {
      reversed.add(key);
      completed.delete(key);
    }
  }

  const visible = [];
  for (const offer of Array.isArray(offers) ? offers : []) {
    if (!offer) continue;
    if (offer.repeatable || offer.kind === 'wall') {
      visible.push(offer);
      continue;
    }
    const { provider, offerId } = offerKey(offer);
    const key = `${provider}:${offerId}`;
    if (completed.has(key) && !reversed.has(key)) continue;
    visible.push(offer);
  }
  return visible;
}

export async function loadUserOfferwallActivity(supabase, userId) {
  const uid = String(userId || '').trim();
  if (!supabase || typeof supabase.from !== 'function' || !uid) return [];
  const { data, error } = await supabase
    .from('offerwall_user_activity')
    .select('user_id, provider, offer_id, event, transaction_id, diamonds, listed_diamonds, category, claimed_minutes, duration_seconds, title, repeatable, created_at')
    .eq('user_id', uid)
    .order('created_at', { ascending: true });
  if (error || !Array.isArray(data)) {
    const fallback = await supabase
      .from('offerwall_user_activity')
      .select('user_id, provider, offer_id, event, transaction_id, diamonds, title, repeatable, created_at')
      .eq('user_id', uid)
      .order('created_at', { ascending: true });
    if (fallback.error || !Array.isArray(fallback.data)) return [];
    return fallback.data;
  }
  return data;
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

  const listedDiamonds = normalizeListedDiamonds(row, event);
  const claimedMinutes = normalizeClaimedMinutes(row);
  const category = row?.category ? String(row.category).trim().slice(0, 80) : null;
  const titleText = row?.title || row?.name;
  const rawDiamonds = row?.diamonds !== undefined && row?.diamonds !== null
    ? Number(row.diamonds)
    : (listedDiamonds || 0);

  const payload = {
    user_id: userId,
    provider,
    offer_id: offerId,
    event,
    transaction_id: row.transactionId ? String(row.transactionId) : null,
    diamonds: Math.trunc(Number.isFinite(rawDiamonds) ? rawDiamonds : 0),
    listed_diamonds: listedDiamonds,
    category,
    claimed_minutes: claimedMinutes,
    title: titleText ? String(titleText).slice(0, 200) : null,
    repeatable: Boolean(row.repeatable),
  };
  if (Number.isFinite(Number(row?.durationSeconds))) {
    payload.duration_seconds = Math.trunc(Number(row.durationSeconds));
  }

  try {
    const { error } = await supabase.from('offerwall_user_activity').insert(payload);
    if (!error) return { ok: true };
    const message = String(error.message || error.code || '');
    if (error.code === '23505' || /duplicate|unique/i.test(message)) {
      return { ok: true, duplicate: true };
    }
    if (error.code === '42703' || /column .* does not exist/i.test(message)) {
      const legacy = await supabase.from('offerwall_user_activity').insert({
        user_id: userId,
        provider,
        offer_id: offerId,
        event,
        transaction_id: payload.transaction_id,
        diamonds: payload.diamonds,
        title: payload.title,
        repeatable: payload.repeatable,
      });
      if (!legacy.error) return { ok: true };
      const legacyMsg = String(legacy.error.message || legacy.error.code || '');
      if (legacy.error.code === '23505' || /duplicate|unique/i.test(legacyMsg)) {
        return { ok: true, duplicate: true };
      }
      return { ok: false, error: legacy.error.message || 'activity_write_failed' };
    }
    return { ok: false, error: error.message || 'activity_write_failed' };
  } catch (error) {
    return { ok: false, error: error?.message || 'activity_write_failed' };
  }
}

export async function recordOfferwallClickOrStart(supabase, row) {
  const requested = String(row?.event || '').trim();
  const event = requested === 'click' || requested === 'view' ? requested : 'start';
  return recordOfferwallActivity(supabase, { ...row, event, transactionId: row?.transactionId || null });
}
