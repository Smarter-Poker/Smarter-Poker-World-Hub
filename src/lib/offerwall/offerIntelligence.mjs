/**
 * First-party offer intelligence for Micro Tasks.
 *
 * Counts view, click, start and credit from our own activity. Quality ranks
 * the feed. Partner copies of the same campaign are chosen by pay and
 * reliability, and only when identity is strict. A rejected listing is never
 * chosen. Displayed time and success stay on offerQuality.displayStats.
 */

import { campaignIdentity, officialStoreDestination, reliabilityScore } from './campaignIdentity.mjs';
import { listingIdOf } from './campaignIdentity.mjs';
import { MIN_QUALITY_STARTS, MIN_TIME_SAMPLES, displayStats, realValueScore } from './offerQuality.mjs';

export const MIN_FUNNEL_VIEWS = 20;
export const MIN_THUMB_VOTES = 8;
export const DISLIKE_HIDE_RATE = 0.5;
export const COMPLAINT_HIDE_RATE = 0.3;
export const MIN_COMPLAINT_STARTS = 10;
export const DROP_OFF_HIDE_RATE = 0.85;

const CREDIT_EVENTS = new Set(['credit', 'completion', 'payout']);
const START_EVENTS = new Set(['start']);
const CLICK_EVENTS = new Set(['click']);
const VIEW_EVENTS = new Set(['view']);

function offerKey(provider, offerId) {
  const p = String(provider || '').trim().toLowerCase();
  const raw = String(offerId || '').trim();
  const id = p && raw.toLowerCase().startsWith(`${p}:`) ? raw.slice(p.length + 1) : raw;
  return p && id ? `${p}:${id}` : '';
}

function playerOf(row) {
  return String(row?.user_id || row?.userId || '').trim();
}

function emptyFunnel(key, provider, offerId) {
  return {
    key,
    provider,
    offerId,
    viewed: new Set(),
    clicked: new Set(),
    started: new Set(),
    credited: new Set(),
    missingClaims: new Set(),
    durations: [],
    diamonds: 0,
  };
}

/** Distinct-player funnel for every offer in the activity rows. */
export function summarizeOfferFunnels(rows) {
  const byOffer = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const provider = String(row?.provider || '').trim();
    const offerId = String(row?.offer_id || row?.offerId || '').trim();
    const key = offerKey(provider, offerId);
    const player = playerOf(row);
    if (!key || !player) continue;
    const current = byOffer.get(key) || emptyFunnel(key, provider, offerId.startsWith(`${provider}:`) ? offerId.slice(provider.length + 1) : offerId);
    const event = String(row?.event || '').trim();
    if (VIEW_EVENTS.has(event)) current.viewed.add(player);
    if (CLICK_EVENTS.has(event)) current.clicked.add(player);
    if (START_EVENTS.has(event) || CLICK_EVENTS.has(event)) current.started.add(player);
    if (CREDIT_EVENTS.has(event) && Number(row?.diamonds) > 0) {
      current.credited.add(player);
      current.diamonds += Math.max(0, Number(row.diamonds) || 0);
      const seconds = Number(row?.duration_seconds);
      if (Number.isFinite(seconds) && seconds > 0) current.durations.push(seconds / 60);
    }
    if (event === 'missing_claim') current.missingClaims.add(player);
    byOffer.set(key, current);
  }

  const summaries = [];
  for (const item of byOffer.values()) {
    const viewed = item.viewed.size;
    const clicked = item.clicked.size;
    const started = item.started.size;
    const credited = item.credited.size;
    summaries.push({
      key: item.key,
      provider: item.provider,
      offerId: item.offerId,
      viewed,
      clicked,
      started,
      credited,
      missingClaims: item.missingClaims.size,
      diamonds: item.diamonds,
      durations: item.durations,
      viewToClick: viewed > 0 ? clicked / viewed : null,
      clickToStart: clicked > 0 ? started / clicked : null,
      startToCredit: started > 0 ? credited / started : null,
      dropOff: started > 0 ? 1 - credited / started : null,
      complaintRate: started > 0 ? item.missingClaims.size / started : null,
    });
  }
  return summaries;
}

export function funnelsByOfferKey(summaries) {
  const map = new Map();
  for (const item of Array.isArray(summaries) ? summaries : []) {
    if (item?.key) map.set(item.key, item);
  }
  return map;
}

export function funnelForOffer(funnelsByKey, offer) {
  if (!funnelsByKey) return null;
  const key = offerKey(offer?.provider, offer?.offer_id || offer?.offerId || offer?.id);
  return funnelsByKey.get(key) || funnelsByKey.get(offer?.id) || null;
}

function clamp01(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0, n));
}

function median(values) {
  const rows = (Array.isArray(values) ? values : []).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (!rows.length) return null;
  const mid = Math.floor(rows.length / 2);
  return rows.length % 2 ? rows[mid] : (rows[mid - 1] + rows[mid]) / 2;
}

/**
 * Combined quality in 0..100. Credit rate, credit speed, complaints and
 * drop-off. Thin samples fall back to the partner conversion and a neutral
 * speed, never a made-up player result.
 */
export function offerQualityScore(offer, funnel, summary) {
  const started = Number(funnel?.started ?? summary?.starts) || 0;
  const credited = Number(funnel?.credited ?? summary?.creditedPlayers ?? summary?.credits) || 0;
  const partner = Number(offer?.conversion ?? offer?.successRatePromised);
  const measuredRate = started >= MIN_QUALITY_STARTS ? credited / started : null;
  const creditRate = measuredRate !== null
    ? clamp01(measuredRate, 0)
    : clamp01(partner > 1 ? partner / 100 : partner, 0.5);

  const durations = Array.isArray(funnel?.durations) && funnel.durations.length
    ? funnel.durations
    : (Array.isArray(summary?.durations) ? summary.durations : []);
  const medianMinutes = median(durations) ?? Number(summary?.medianMinutes);
  const claimed = Number(offer?.claimedMinutes ?? offer?.estimatedMinutes ?? offer?.estimated_minutes);
  let speedScore = 0.5;
  if (durations.length >= MIN_TIME_SAMPLES && Number.isFinite(medianMinutes) && medianMinutes > 0) {
    const target = Number.isFinite(claimed) && claimed > 0 ? claimed : 30;
    speedScore = clamp01(target / Math.max(medianMinutes, 1), 0.5);
  }

  const complaintRate = started >= MIN_COMPLAINT_STARTS
    ? clamp01(funnel?.complaintRate, 0)
    : 0;
  const dropOff = started >= MIN_QUALITY_STARTS
    ? clamp01(funnel?.dropOff ?? (1 - creditRate), 0)
    : clamp01(1 - creditRate, 0.5);

  const score = 100 * (
    0.40 * creditRate
    + 0.20 * speedScore
    + 0.20 * (1 - complaintRate)
    + 0.20 * (1 - dropOff)
  );
  return Math.round(score * 10) / 10;
}

export function compareByQuality(left, right) {
  return (Number(right?.qualityScore) || 0) - (Number(left?.qualityScore) || 0)
    || (Number(right?.valueScore) || 0) - (Number(left?.valueScore) || 0)
    || String(left?.id || '').localeCompare(String(right?.id || ''));
}

/** Hide when first-party funnel or complaints are confidently bad. */
export function intelligenceHideDecision(offer, funnel) {
  const reasons = [];
  if (!funnel) return { hide: false, reasons };
  if (funnel.started >= MIN_QUALITY_STARTS && funnel.dropOff !== null && funnel.dropOff >= DROP_OFF_HIDE_RATE) {
    reasons.push('high_drop_off');
  }
  if (funnel.started >= MIN_COMPLAINT_STARTS && funnel.complaintRate !== null && funnel.complaintRate >= COMPLAINT_HIDE_RATE) {
    reasons.push('high_missing_credit');
  }
  if (funnel.viewed >= MIN_FUNNEL_VIEWS && funnel.clicked === 0 && funnel.started === 0) {
    reasons.push('viewed_never_opened');
  }
  return { hide: reasons.length > 0, reasons };
}

export function thumbsFromRatings(ratingRows = []) {
  const map = new Map();
  for (const row of Array.isArray(ratingRows) ? ratingRows : []) {
    const key = String(row?.offer_key || '').trim().toLowerCase();
    const score = Number(row?.rating);
    if (!key || !Number.isFinite(score)) continue;
    if (row.source && row.source !== 'player_review') continue;
    const bucket = map.get(key) || { up: 0, down: 0, count: 0 };
    bucket.count += 1;
    if (score >= 4) bucket.up += 1;
    else if (score <= 2) bucket.down += 1;
    map.set(key, bucket);
  }
  return map;
}

export function shouldAutoHideDislikedOffer(thumbs) {
  const count = Number(thumbs?.count) || 0;
  const down = Number(thumbs?.down) || 0;
  if (count < MIN_THUMB_VOTES) return false;
  return down / count >= DISLIKE_HIDE_RATE;
}

export function thumbOfRating(rating) {
  const n = Number(rating);
  if (!Number.isFinite(n)) return null;
  if (n >= 4) return 'up';
  if (n <= 2) return 'down';
  return null;
}

export function ratingFromThumb(thumb) {
  const value = String(thumb || '').trim().toLowerCase();
  if (value === 'up' || value === '1' || value === 'true') return 5;
  if (value === 'down' || value === '0' || value === 'false') return 1;
  return null;
}

/** Strict campaign identity: store ids, original campaign, or destination. Never title alone. */
export function strictCampaignKey(offer) {
  const identity = campaignIdentity(offer);
  if (identity.appleAppId) return `ios:${identity.appleAppId}`;
  if (identity.androidPackage) return `android:${identity.androidPackage}`;
  if (identity.originalCampaignId) return `campaign:${identity.originalCampaignId}`;
  const store = officialStoreDestination(offer?.storeUrl || offer?.store_url || offer?.trackingUrl || offer?.clickUrl || '');
  if (store) return `store:${store}`;
  return identity.listingId || listingIdOf(offer);
}

export function strictlySameCampaign(left, right) {
  const a = campaignIdentity(left);
  const b = campaignIdentity(right);
  if (!a || !b) return false;
  if (a.listingId && a.listingId === b.listingId) return true;
  if (a.originalCampaignId && b.originalCampaignId && a.originalCampaignId === b.originalCampaignId
    && a.provider && a.provider === b.provider) return true;
  if (a.appleAppId && b.appleAppId && a.appleAppId === b.appleAppId) return true;
  if (a.androidPackage && b.androidPackage && a.androidPackage === b.androidPackage) return true;
  const leftStore = officialStoreDestination(left?.storeUrl || left?.store_url || left?.trackingUrl || left?.clickUrl || '');
  const rightStore = officialStoreDestination(right?.storeUrl || right?.store_url || right?.trackingUrl || right?.clickUrl || '');
  if (leftStore && rightStore && leftStore === rightStore) return true;
  return false;
}

function creditRateOf(offer) {
  const measured = Number(offer?.measuredSuccessRate ?? offer?.measured_success_rate ?? offer?.successRate);
  if (Number.isFinite(measured) && measured > 0) return measured > 1 ? measured / 100 : measured;
  const conversion = Number(offer?.conversion);
  if (Number.isFinite(conversion) && conversion > 0) return conversion > 1 ? conversion / 100 : conversion;
  return 0.5;
}

/** Higher pay and higher credit reliability both raise the route score. */
export function partnerRouteScore(offer) {
  const payout = Math.max(0, Number(offer?.payoutDiamonds ?? offer?.payout_diamonds) || 0);
  const reliability = reliabilityScore(offer);
  return payout * Math.max(0.05, creditRateOf(offer)) * (1 + Math.max(0, reliability));
}

function isRejectedListing(offer) {
  const reason = String(offer?.hidden_reason || offer?.hiddenReason || '').toLowerCase();
  if (offer?.status === 'hidden' && /reject|excluded|prohibited/.test(reason)) return true;
  return offer?.rejected === true;
}

/**
 * When the same campaign is listed on two networks, keep the copy that pays
 * more and credits more reliably. Title-only matches stay separate. A rejected
 * listing is never chosen.
 */
export function dedupeOffersByPayAndReliability(offers) {
  const groups = [];
  for (const offer of Array.isArray(offers) ? offers : []) {
    if (!offer || isRejectedListing(offer)) continue;
    if (offer.kind === 'wall') {
      groups.push([offer]);
      continue;
    }
    const found = groups.find((group) => group[0]?.kind !== 'wall' && strictlySameCampaign(group[0], offer));
    if (found) found.push(offer);
    else groups.push([offer]);
  }
  return groups.map((group) => {
    if (group.length === 1) return group[0];
    return [...group].sort((left, right) => (
      partnerRouteScore(right) - partnerRouteScore(left)
      || (Number(right.payoutDiamonds) || 0) - (Number(left.payoutDiamonds) || 0)
      || String(left.id || '').localeCompare(String(right.id || ''))
    ))[0];
  });
}

export function attachOfferIntelligence(offer, { funnel, summary, thumbs } = {}) {
  const stats = displayStats({
    ...offer,
    claimedMinutes: offer?.claimedMinutes ?? offer?.estimatedMinutes,
    conversion: offer?.conversion,
  }, summary);
  const qualityScore = offerQualityScore(offer, funnel, summary);
  return {
    ...offer,
    ...stats,
    qualityScore,
    valueScore: realValueScore(offer, summary),
    funnel: funnel ? {
      viewed: funnel.viewed,
      clicked: funnel.clicked,
      started: funnel.started,
      credited: funnel.credited,
    } : null,
    thumbsUp: thumbs?.up || 0,
    thumbsDown: thumbs?.down || 0,
  };
}

