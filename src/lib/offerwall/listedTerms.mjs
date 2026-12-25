/**
 * What an offer lists, read on the server.
 *
 * A screen-out pays half of the listed Diamonds and a missing-Diamonds claim is
 * settled from them, so the browser never states the amount: a player could
 * write any number into the request. The amount comes from the synced catalog.
 * A live offer that is not in the catalog (a player outside the United States)
 * carries `listingProof`, which the feed signs for that player, offer and amount.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { SURVEY_REWARD_DIAMONDS } from '../playerSurvey/constants.mjs';

const OWN_SURVEY_PROVIDERS = new Set(['smarterpoker', 'smarter']);

export function rawOfferId(provider, offerId) {
  const id = String(offerId || '').trim();
  const prefix = `${String(provider || '').trim()}:`;
  return prefix.length > 1 && id.toLowerCase().startsWith(prefix.toLowerCase()) ? id.slice(prefix.length).trim() : id;
}

function proofKey(env) {
  return String(env?.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

function signListing({ userId, provider, offerId, diamonds }, key) {
  return createHmac('sha256', key)
    .update(['offer-listing-v1', userId, provider, rawOfferId(provider, offerId), diamonds].join('|'))
    .digest('hex')
    .slice(0, 32);
}

/** `<amount>.<signature>` for one player's live offer, or '' when it cannot be signed. */
export function listingProof({ userId, provider, offerId, diamonds }, env = process.env) {
  const key = proofKey(env);
  const amount = Math.trunc(Number(diamonds) || 0);
  if (!key || !userId || !provider || !offerId || amount <= 0) return '';
  return `${amount}.${signListing({ userId, provider, offerId, diamonds: amount }, key)}`;
}

export function diamondsFromListingProof({ userId, provider, offerId, proof }, env = process.env) {
  const key = proofKey(env);
  const match = /^([1-9]\d{0,8})\.([0-9a-f]{32})$/.exec(String(proof || ''));
  if (!key || !match || !userId || !provider || !offerId) return 0;
  const expected = signListing({ userId, provider, offerId, diamonds: Number(match[1]) }, key);
  return timingSafeEqual(Buffer.from(expected), Buffer.from(match[2])) ? Number(match[1]) : 0;
}

async function catalogRow(supabase, provider, offerId) {
  if (typeof supabase?.from !== 'function' || !provider || !offerId) return null;
  try {
    const { data, error } = await supabase
      .from('micro_task_offers')
      .select('title, category, payout_diamonds, claimed_minutes')
      .eq('id', `${provider}:${offerId}`)
      .maybeSingle();
    return error ? null : data || null;
  } catch {
    return null;
  }
}

/** Fields an activity row stores for a start or a click. Unknown amounts stay null. */
export async function listedTermsFor(supabase, { userId, provider: rawProvider, offerId: rawId, proof }, env = process.env) {
  const provider = String(rawProvider || '').trim().toLowerCase();
  const offerId = rawOfferId(provider, rawId);
  if (OWN_SURVEY_PROVIDERS.has(provider)) {
    return { provider, offerId, listedDiamonds: SURVEY_REWARD_DIAMONDS, claimedMinutes: null, title: '', category: 'surveys' };
  }
  const row = await catalogRow(supabase, provider, offerId);
  const listed = Math.trunc(Number(row?.payout_diamonds) || 0)
    || diamondsFromListingProof({ userId, provider, offerId, proof }, env);
  return {
    provider,
    offerId,
    listedDiamonds: listed > 0 ? listed : null,
    claimedMinutes: Number(row?.claimed_minutes) > 0 ? Number(row.claimed_minutes) : null,
    title: String(row?.title || ''),
    category: String(row?.category || ''),
  };
}

/**
 * Our own id for an offer a partner names by the ad network's id. Offerwall.GG
 * lists offers under its `id` and calls back with `externalId`.
 */
export async function catalogOfferIdFor(supabase, { provider, offerId }) {
  const id = String(offerId || '').trim();
  if (!id || !provider || typeof supabase?.from !== 'function') return id;
  try {
    const { data, error } = await supabase
      .from('micro_task_offers')
      .select('offer_id')
      .eq('provider', provider)
      .eq('external_offer_id', id)
      .order('last_seen_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    return (!error && String(data?.offer_id || '').trim()) || id;
  } catch {
    return id;
  }
}
