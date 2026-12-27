/**
 * Campaign identity for Micro Tasks.
 *
 * Matching uses provider, publisher account, placement, offer ID, advertiser,
 * original campaign ID, store IDs, normalized names, destination domain+path,
 * requirements, milestones, reward structure, purchase conditions and known
 * funnel traits. Tracking and player parameters are stripped for identity.
 * Launch still uses the original authorized attribution URL.
 *
 * Equivalence is specific. A game that mentions coins, rewards, optional
 * purchases or virtual currency is not treated as a rejected campaign.
 */

const TRACKING_PARAMS = new Set([
  'user_id', 'userid', 'user', 'uid', 'u', 'sid', 'subid', 'sub_id', 'aff_sub',
  'aff_sub2', 'aff_sub3', 'aff_sub4', 'aff_sub5', 'ml_sub1', 'ml_sub2',
  'ext_user_id', 'click_id', 'clickid', 'transaction_id', 'tid', 'session',
  'session_id', 'playerid', 'player_id', 's1', 's2', 's3', 's4', 's5',
  'aff_id', 'affid', 'placement', 'placement_id', 'pubid', 'publisher_id',
  'app_id', 'appid', 'idfa', 'gaid', 'device_id', 'ip', 'ua', 'useragent',
]);

const PLATFORM_TAIL = /(?:\s+[-–—|]\s+(?:(?:iphone|ipad|ios|android|desktop|windows|mac(?:\s*os)?|web|mobile)(?:\/(?:iphone|ipad|ios|android|desktop|windows|mac(?:\s*os)?))*|cpi|cpa|cpe|soi|doi|cpl|cpc|us|usa|uk|ca|au|de|br|mx|intl|global|[a-z]{2}(?:,\s*[a-z]{2})+))+\s*$/i;
const PLATFORM_TOKENS = new Set(['iphone', 'ipad', 'ios', 'android', 'desktop', 'windows', 'mac', 'macos', 'web', 'mobile']);
const PRICING_TOKENS = new Set(['cpi', 'cpa', 'cpe', 'soi', 'doi', 'cpl', 'cpc']);
// Conservative geo suffixes used by partner titles. Do not strip every ISO
// code: "Spot It" ends in Italy's code and is part of the game name.
const GEO_TOKENS = new Set(['us', 'usa', 'uk', 'ca', 'au', 'de', 'br', 'mx', 'intl', 'global']);

const GIFT_CARD_BAIT = /\b(?:gift\s*cards?|giftcards?|vouchers?)\b/i;
const PRIZE_BAIT = /(?:\$\s*\d[\d,]*(?:\.\d+)?|\b\d[\d,]*\s*(?:dollar|usd)\b).{0,40}\b(?:gift\s*cards?|giftcards?|vouchers?|cash|rewarded)\b|\b(?:win|claim|get)\b.{0,30}(?:\$\s*\d|\bgift\s*cards?|\bvouchers?|\bcash\b)/i;
const CASH_PRIZE = /\b(?:apple\s+cash|apple\s+pay|cash\s*app|venmo)\b.{0,20}\$\s*\d|\$\s*\d[\d,]*.{0,20}\b(?:cash|venmo|cash\s*app)\b/i;
const DEAL_COMPLETION = /\b(?:qualifying deal|deal completion|complete (?:a |one |any |level \d+ )?deal)\b/i;
const SURVEY_TO_SHOPPING = /\b(?:survey|questionnaire)\b.{0,80}\b(?:shop|shopping|purchase|buy|deal|gift\s*card)\b|\b(?:shop|shopping|purchase|deal)\b.{0,80}\b(?:survey|questionnaire)\b/i;
const MANDATORY_PURCHASE = /\b(?:purchase required|must (?:buy|purchase)|make (?:a |an |your )?(?:first |qualifying )?(?:purchase|order)|complete (?:a |an |your )?(?:first |qualifying )?(?:purchase|order)|in[- ]app purchase required|paid trial|subscription required)\b/i;
const OPTIONAL_PURCHASE = /\b(?:optional(?:ly)? (?:purchase|buy|iap)|purchases? (?:are )?optional|no purchases? required)\b/i;
const FINANCIAL = /\b(?:deposit|credit\s*card|debit\s*card|link your bank|fund your account|minimum spend|paid subscription|wager|crypto|invest(?:ing|ment)?)\b/i;

const STORE_HOSTS = new Set(['apps.apple.com', 'itunes.apple.com', 'play.google.com']);

const KNOWN_ADVERTISERS = Object.freeze([
  'ebay', 'amazon', 'walmart', 'target', 'costco', 'mcdonalds', 'kfc', 'taco bell',
  'sams club', 'sam s club', 'venmo', 'apple pay', 'apple cash', 'cash app',
  'appkarma', 'mintkarma', 'brandbee', 'rewardspark',
]);

export function listingIdOf(offer) {
  const provider = String(offer?.provider || '').trim().toLowerCase();
  const raw = String(offer?.offer_id || offer?.offerId || offer?.id || '').trim();
  if (!provider && raw.includes(':')) return raw.toLowerCase();
  const offerId = raw.toLowerCase().startsWith(`${provider}:`) ? raw.slice(provider.length + 1) : raw;
  return provider && offerId ? `${provider}:${offerId}` : '';
}

export function normalizeCampaignName(value) {
  // Strip trademark marks before NFKD: compatibility decomposition turns ™
  // into the letters "tm" and would glue them onto the campaign name.
  let text = String(value || '')
    .replace(/[®™⁎©]/g, ' ')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&amp;/gi, '&')
    .replace(/[*]/g, '')
    .toLowerCase();
  for (let pass = 0; pass < 8; pass += 1) {
    const next = text.replace(PLATFORM_TAIL, '').trim();
    if (!next || next === text) break;
    text = next;
  }
  text = text.replace(/\b(?:cpe|cpi|soi|cpa|cpc|cpl|doi)\b/g, ' ');
  const parts = text.replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  while (parts.length > 1) {
    const last = parts[parts.length - 1];
    if (PLATFORM_TOKENS.has(last) || PRICING_TOKENS.has(last) || GEO_TOKENS.has(last)) {
      parts.pop();
      continue;
    }
    break;
  }
  return parts.join(' ');
}

export function destinationKey(raw) {
  const text = String(raw || '').trim();
  if (!text) return '';
  try {
    const url = new URL(text);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const kept = [];
    for (const [key, value] of url.searchParams.entries()) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) continue;
      if (key.toLowerCase() === 'id' || key.toLowerCase() === 'idfa') {
        kept.push(`${key.toLowerCase()}=${value}`);
      }
    }
    kept.sort();
    return `${host}${path}${kept.length ? `?${kept.join('&')}` : ''}`;
  } catch {
    return '';
  }
}

export function appleAppIdOf(offer) {
  const direct = String(offer?.appleAppId || offer?.apple_app_id || offer?.iosAppId || '').trim();
  if (/^\d{5,}$/.test(direct)) return direct;
  const blob = [offer?.storeUrl, offer?.store_url, offer?.tracking_url, offer?.trackingUrl, offer?.clickUrl, offer?.preview_url, offer?.previewUrl]
    .map((item) => String(item || '')).join(' ');
  const match = /(?:apps|itunes)\.apple\.com\/[^?\s]*\/id(\d{5,})/i.exec(blob) || /\bid(\d{8,})\b/.exec(blob);
  return match ? match[1] : '';
}

export function androidPackageOf(offer) {
  const direct = String(offer?.androidPackage || offer?.android_package || offer?.packageName || offer?.package_name || '').trim();
  if (/^[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+$/i.test(direct)) return direct.toLowerCase();
  const blob = [offer?.storeUrl, offer?.store_url, offer?.tracking_url, offer?.trackingUrl, offer?.clickUrl, offer?.preview_url]
    .map((item) => String(item || '')).join(' ');
  const match = /[?&]id=([a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+)/i.exec(blob);
  return match ? match[1].toLowerCase() : '';
}

function offerText(offer) {
  const steps = Array.isArray(offer?.milestones) ? offer.milestones : [];
  return [
    offer?.title, offer?.name, offer?.description, offer?.requirements,
    ...steps.map((step) => `${step?.title || ''} ${step?.description || ''}`),
  ].map((item) => String(item || '')).join(' \n ');
}

export function funnelTraitsOf(offer) {
  const text = offerText(offer);
  const title = String(offer?.title || offer?.name || '');
  const traits = [];
  if (GIFT_CARD_BAIT.test(title) || (GIFT_CARD_BAIT.test(text) && PRIZE_BAIT.test(title))) traits.push('gift_card_bait');
  if (PRIZE_BAIT.test(title) || CASH_PRIZE.test(title) || CASH_PRIZE.test(text)) traits.push('prize_bait');
  if (DEAL_COMPLETION.test(text)) traits.push('deal_completion');
  if (SURVEY_TO_SHOPPING.test(text)) traits.push('survey_to_shopping');
  if (MANDATORY_PURCHASE.test(text) && !OPTIONAL_PURCHASE.test(text)) traits.push('purchase_required');
  return traits;
}

export function purchaseConditionsOf(offer) {
  const text = offerText(offer);
  const conditions = [];
  if (OPTIONAL_PURCHASE.test(text)) conditions.push('optional_purchase');
  if (MANDATORY_PURCHASE.test(text) && !OPTIONAL_PURCHASE.test(text)) conditions.push('mandatory_purchase');
  if (FINANCIAL.test(text) && !OPTIONAL_PURCHASE.test(text)) conditions.push('financial_condition');
  return conditions;
}

export function rewardStructureOf(offer) {
  const steps = Array.isArray(offer?.milestones) ? offer.milestones : [];
  const paying = steps.filter((step) => Number(step?.payoutDiamonds) > 0);
  const total = Math.floor(Number(offer?.payout_diamonds ?? offer?.payoutDiamonds ?? offer?.diamonds) || 0);
  const sum = paying.reduce((acc, step) => acc + Math.floor(Number(step.payoutDiamonds) || 0), 0);
  return {
    total,
    milestoneCount: paying.length,
    milestoneSum: sum,
    milestoneTitles: paying.map((step) => normalizeCampaignName(step.title)).filter(Boolean),
  };
}

export function campaignIdentity(offer) {
  const listingId = listingIdOf(offer);
  const provider = String(offer?.provider || listingId.split(':')[0] || '').trim().toLowerCase();
  const title = String(offer?.title || offer?.name || '');
  const appName = normalizeCampaignName(title);
  const named = normalizeCampaignName(offer?.advertiser || offer?.advertiserName || offer?.brand || '');
  const fromTitle = KNOWN_ADVERTISERS.find((brand) => appName.includes(brand) || normalizeCampaignName(title).includes(brand));
  const advertiser = named || fromTitle || normalizeCampaignName(title.split(/[-:]/)[0]);
  return {
    listingId,
    provider,
    publisherAccount: String(offer?.publisherAccount || offer?.publisher_account || offer?.account || '').trim().toLowerCase(),
    placement: String(offer?.placement || offer?.placementId || offer?.placement_id || '').trim().toLowerCase(),
    offerId: listingId.includes(':') ? listingId.slice(listingId.indexOf(':') + 1) : listingId,
    advertiser,
    originalCampaignId: String(offer?.originalCampaignId || offer?.campaign_id || offer?.campaignId || offer?.external_offer_id || offer?.externalOfferId || '').trim(),
    appleAppId: appleAppIdOf(offer),
    androidPackage: androidPackageOf(offer),
    appName,
    advertiserName: advertiser,
    destination: destinationKey(offer?.tracking_url || offer?.trackingUrl || offer?.clickUrl || offer?.destination || ''),
    requirements: normalizeCampaignName(offer?.requirements || ''),
    milestones: rewardStructureOf(offer).milestoneTitles,
    reward: rewardStructureOf(offer),
    purchaseConditions: purchaseConditionsOf(offer),
    funnelTraits: funnelTraitsOf(offer),
    category: String(offer?.category || '').trim().toLowerCase(),
  };
}

export function officialStoreDestination(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (host === 'apps.apple.com' || host === 'itunes.apple.com') {
    return /\/id\d{5,}/i.test(url.pathname) ? url.toString() : null;
  }
  if (host === 'play.google.com') {
    const id = url.searchParams.get('id') || '';
    return url.pathname === '/store/apps/details' && /^[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+$/i.test(id)
      ? url.toString()
      : null;
  }
  return null;
}

export function lookalikeStoreHost(raw) {
  const text = String(raw || '').trim();
  if (!text) return false;
  try {
    const host = new URL(text).hostname.toLowerCase();
    if (STORE_HOSTS.has(host)) return false;
    return /(?:^|\.)apple\.com$|(?:^|\.)google\.com$|apps-apple|play-google|appstore|googleplay/.test(host)
      || host.includes('apps.apple.com')
      || host.includes('play.google.com');
  } catch {
    return false;
  }
}

export function identitiesMatch(left, right, { withheld = false } = {}) {
  if (!left || !right) return false;
  if (left.listingId && left.listingId === right.listingId) return true;
  if (left.originalCampaignId && right.originalCampaignId && left.originalCampaignId === right.originalCampaignId) return true;
  if (left.appleAppId && right.appleAppId && left.appleAppId === right.appleAppId) return true;
  if (left.androidPackage && right.androidPackage && left.androidPackage === right.androidPackage) return true;
  if (left.destination && right.destination && left.destination === right.destination
    && !/offerwall\.gg|admantum\.com|offery\.io|ogads\.com/.test(left.destination)) return true;

  const sameName = left.appName && right.appName && left.appName === right.appName;
  const sameAdvertiser = left.advertiserName && right.advertiserName
    && left.advertiserName.length >= 4 && left.advertiserName === right.advertiserName;
  const sharedFunnel = left.funnelTraits.filter((trait) => right.funnelTraits.includes(trait));
  const bait = sharedFunnel.some((trait) => ['gift_card_bait', 'prize_bait', 'deal_completion', 'survey_to_shopping', 'purchase_required'].includes(trait));

  if (withheld) {
    return Boolean((sameName || sameAdvertiser) && (left.appleAppId || left.androidPackage || left.destination) && bait);
  }
  if ((sameName || sameAdvertiser) && bait) return true;
  if (sameName && left.funnelTraits.length && right.funnelTraits.length && sharedFunnel.length) return true;
  return false;
}

export function reliabilityScore(offer) {
  const success = Number(offer?.successRate ?? offer?.measured_success_rate ?? offer?.measuredSuccessRate);
  const conversion = Number(offer?.conversion);
  const rating = Number(offer?.rating);
  let score = 0;
  if (Number.isFinite(success) && success > 0) score += (success > 1 ? success / 100 : success) * 4;
  if (Number.isFinite(conversion) && conversion > 0) score += (conversion > 1 ? conversion / 100 : conversion) * 2;
  if (Number.isFinite(rating) && rating > 0) score += Math.min(5, rating) / 5;
  return score;
}

export function dedupeKeyForCampaign(offer) {
  const identity = campaignIdentity(offer);
  if (identity.appleAppId) return `ios:${identity.appleAppId}`;
  if (identity.androidPackage) return `android:${identity.androidPackage}`;
  if (identity.appName) {
    const devices = Array.isArray(offer?.devices) ? offer.devices : [];
    const os = devices.length === 1 ? `:${String(devices[0]).toLowerCase()}` : '';
    return `name:${identity.appName}${os}`;
  }
  return identity.listingId;
}

/** Prefer the more reliable legitimate copy, not the highest headline reward. */
export function dedupeOffersByReliability(offers) {
  const best = new Map();
  for (const offer of Array.isArray(offers) ? offers : []) {
    if (!offer) continue;
    const key = offer.kind === 'wall' ? offer.id : dedupeKeyForCampaign(offer);
    if (!key) continue;
    const current = best.get(key);
    if (!current) {
      best.set(key, offer);
      continue;
    }
    const nextScore = reliabilityScore(offer);
    const currScore = reliabilityScore(current);
    if (nextScore > currScore) best.set(key, offer);
    else if (nextScore === currScore && (Number(offer.payoutDiamonds) || 0) < (Number(current.payoutDiamonds) || 0)) {
      best.set(key, offer);
    }
  }
  return [...best.values()];
}
