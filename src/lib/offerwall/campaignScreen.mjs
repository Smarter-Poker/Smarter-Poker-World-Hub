/**
 * Authoritative Micro Task screening.
 *
 * Decision order:
 *  1 global prohibited campaigns
 *  2 financial conditions
 *  3 misleading promo language
 *  4 rejected-campaign equivalents
 *  5 known broken destinations
 *  6 exact approved terms
 *  7 device/geo
 *  8 reward accuracy
 *  9 destination restrictions
 * 10 verification evidence
 *
 * A rejection beats an approval from any other account. Uncertain identity
 * stays unpublished pending review. First-party surveys stay on their own
 * path. Settlement, holds and historical claims are not decided here.
 */
import { offerOpenIn } from './feedIntelligence.mjs';
import { warningsOf, isMoneyTask } from './guidance.mjs';
import { provenDifferentFrom, reviewedTask } from './reviewedTasks.mjs';
import {
  campaignIdentity,
  funnelTraitsOf,
  lookalikeStoreHost,
  officialStoreDestination,
  purchaseConditionsOf,
  rewardStructureOf,
} from './campaignIdentity.mjs';
import { matchRegistry, registryEntry, registryTitleMatches } from './rejectionRegistry.mjs';

export const SCREEN_HIDDEN = Object.freeze({
  rejected: 'rejected_campaign',
  withheld: 'withheld_pending_review',
  review: 'pending_review',
  broken: 'broken_destination',
});

const FIRST_PARTY = new Set(['smarterpoker', 'smarter']);
const BROKEN_IDS = new Set(['offerwallgg:1783', 'admantum:19670839']);
const GLOBAL_PROHIBITED = new Set([
  'offerwallgg:185385',
  'offerwallgg:1783',
  'admantum:19670839',
  'admantum:19668926',
  'admantum:19669996',
  'admantum:19670369',
  'admantum:19671271',
  'offerwallgg:135199',
  'offerwallgg:223211',
  'offerwallgg:24470',
  'offerwallgg:471380',
  'offerwallgg:288842',
  'offerwallgg:405178',
]);

function unpublished(step, reason, extra = {}) {
  return {
    publish: false,
    state: extra.state || 'rejected',
    step,
    reason,
    hiddenReason: extra.hiddenReason || SCREEN_HIDDEN.rejected,
    identity: extra.identity,
    match: extra.match || null,
  };
}

function firstParty(offer) {
  const provider = String(offer?.provider || '').trim().toLowerCase();
  return FIRST_PARTY.has(provider);
}

function catalogShape(offer) {
  if (!offer || typeof offer !== 'object') return offer;
  if (offer.payout_diamonds != null || offer.offer_id) return offer;
  const identity = campaignIdentity(offer);
  return {
    ...offer,
    id: identity.listingId || offer.id,
    offer_id: identity.offerId,
    payout_diamonds: offer.payoutDiamonds ?? offer.diamonds ?? offer.payout_diamonds,
    tracking_url: offer.tracking_url || offer.trackingUrl || offer.clickUrl,
  };
}

export function screenCampaign(offer, context = {}) {
  const row = catalogShape(offer);
  const identity = campaignIdentity(row);
  if (firstParty(row)) {
    return { publish: true, state: 'approved', step: 10, reason: 'first_party', identity };
  }
  if (!identity.listingId || !identity.appName) {
    return unpublished(10, 'uncertain_identity', { state: 'review', hiddenReason: SCREEN_HIDDEN.review, identity });
  }

  // 1. Global prohibited campaigns
  if (GLOBAL_PROHIBITED.has(identity.listingId) || BROKEN_IDS.has(identity.listingId)) {
    const broken = BROKEN_IDS.has(identity.listingId);
    return unpublished(1, broken ? 'known_broken_destination' : 'global_prohibited', {
      state: broken ? 'broken' : 'rejected',
      hiddenReason: broken ? SCREEN_HIDDEN.broken : SCREEN_HIDDEN.rejected,
      identity,
    });
  }
  const exact = registryEntry(identity.listingId);
  if (exact?.standing === 'rejected') {
    return unpublished(1, exact.reason, { identity, match: exact });
  }

  const traits = funnelTraitsOf(row);
  const purchases = purchaseConditionsOf(row);
  const warnings = warningsOf({
    ...row,
    payoutDiamonds: row.payoutDiamonds ?? row.payout_diamonds,
    description: row.description,
    requirements: row.requirements,
    milestones: row.milestones,
  });

  // 2. Financial conditions
  if (purchases.includes('mandatory_purchase') || purchases.includes('financial_condition') || isMoneyTask(warnings)) {
    return unpublished(2, 'financial_condition', { identity });
  }

  // 3. Misleading promo language
  if (traits.includes('gift_card_bait') || traits.includes('prize_bait') || traits.includes('survey_to_shopping') || traits.includes('deal_completion')) {
    return unpublished(3, 'misleading_promo', { identity });
  }
  if (identity.category === 'games' && (traits.includes('deal_completion') || traits.includes('gift_card_bait'))) {
    return unpublished(3, 'false_game_category', { identity });
  }

  // 4. Rejected-campaign equivalents. A rejection beats approval elsewhere.
  // Title matches compare real normalized campaign names, not listing IDs.
  // A withheld title match from another account stays unpublished unless this
  // approval is marked as a proven-different campaign with recorded evidence.
  const titleHits = registryTitleMatches(row);
  const uncoveredRejected = titleHits.find((hit) => hit.standing === 'rejected' && !provenDifferentFrom(identity.listingId, hit.id));
  if (uncoveredRejected) {
    return unpublished(4, 'rejected_equivalent', { identity, match: uncoveredRejected });
  }
  const uncoveredWithheld = titleHits.find((hit) => hit.standing === 'withheld' && !provenDifferentFrom(identity.listingId, hit.id));
  if (uncoveredWithheld) {
    return unpublished(4, 'withheld_equivalent', {
      state: 'withheld',
      hiddenReason: SCREEN_HIDDEN.withheld,
      identity,
      match: uncoveredWithheld,
    });
  }
  const matched = matchRegistry(row);
  if (matched?.entry?.standing === 'rejected' && !provenDifferentFrom(identity.listingId, matched.entry.id)) {
    return unpublished(4, 'rejected_equivalent', { identity, match: matched.entry });
  }
  if (matched?.entry?.standing === 'withheld' && matched.entry.id !== identity.listingId
      && !provenDifferentFrom(identity.listingId, matched.entry.id)) {
    return unpublished(4, 'withheld_equivalent', {
      state: 'withheld',
      hiddenReason: SCREEN_HIDDEN.withheld,
      identity,
      match: matched.entry,
    });
  }
  if (exact?.standing === 'withheld') {
    return unpublished(4, 'withheld_pending_review', {
      state: 'withheld',
      hiddenReason: SCREEN_HIDDEN.withheld,
      identity,
      match: exact,
    });
  }

  // 5. Known broken destinations
  if (row.hidden_reason === 'launch_failed' || row.frameBlocked === true || context.frameBlocked === true) {
    return unpublished(5, 'broken_destination', { state: 'broken', hiddenReason: SCREEN_HIDDEN.broken, identity });
  }

  // 6. Exact approved terms
  const approved = reviewedTask({
    ...row,
    id: identity.listingId,
    status: row.status || 'live',
    payout_diamonds: row.payout_diamonds ?? row.payoutDiamonds,
  });
  if (!approved) {
    return unpublished(6, 'not_reviewed', { state: 'review', hiddenReason: SCREEN_HIDDEN.review, identity });
  }

  // 7. Device / geo
  const country = String(context.country || '').trim().toUpperCase();
  if (country && !offerOpenIn(row, country)) {
    return unpublished(7, 'closed_here', { state: 'closed', hiddenReason: SCREEN_HIDDEN.review, identity });
  }
  const device = String(context.device || '').trim().toLowerCase();
  const devices = Array.isArray(row.devices) ? row.devices.map((item) => String(item).toLowerCase()) : [];
  if (device && devices.length === 1 && devices[0] !== device && devices[0] !== 'web') {
    return unpublished(7, 'wrong_device', { state: 'closed', hiddenReason: SCREEN_HIDDEN.review, identity });
  }

  // 8. Reward accuracy
  const reward = rewardStructureOf(row);
  if (reward.milestoneCount > 0 && reward.total > 0 && reward.milestoneSum !== reward.total) {
    return unpublished(8, 'reward_mismatch', { identity });
  }

  // 9. Destination restrictions
  const destination = String(row.tracking_url || row.trackingUrl || row.clickUrl || context.destination || '');
  if (lookalikeStoreHost(destination)) {
    return unpublished(9, 'lookalike_store', { identity });
  }
  if (context.externalRedirect && !officialStoreDestination(context.externalRedirect) && !officialStoreDestination(destination)) {
    return unpublished(9, 'unrestricted_redirect', { identity });
  }

  // 10. Verification evidence
  if (row.status && !['live', 'featured', 'probation'].includes(String(row.status))) {
    return unpublished(10, 'not_live', { state: 'expired', hiddenReason: SCREEN_HIDDEN.review, identity });
  }

  return { publish: true, state: 'approved', step: 10, reason: 'approved', identity };
}

export function publishableTask(row, context = {}) {
  return screenCampaign(row, context).publish === true;
}

export function catalogHideReason(offer) {
  const decision = screenCampaign({ ...offer, status: offer?.status || 'live' });
  if (decision.publish) return null;
  if (decision.state === 'review') return null;
  return decision.hiddenReason;
}

export function approvedListCollisions(reviewed) {
  const hits = [];
  for (const item of Array.isArray(reviewed) ? reviewed : []) {
    if (!item || typeof item === 'string' || !item.title) continue;
    const id = String(item.id || '').trim();
    const [provider, ...rest] = id.split(':');
    const offer = {
      ...item,
      id,
      provider: item.provider || provider,
      offer_id: item.offer_id || rest.join(':'),
      title: item.title,
      status: item.status || 'live',
    };
    for (const hit of registryTitleMatches(offer)) {
      hits.push({ id, title: offer.title, match: hit, how: 'normalized_title' });
    }
    const match = matchRegistry(offer);
    if (match?.entry && match.how !== 'listing_id' && !hits.some((row) => row.id === id && row.match.id === match.entry.id)) {
      hits.push({ id, title: offer.title, match: match.entry, how: match.how });
    }
  }
  return hits;
}
