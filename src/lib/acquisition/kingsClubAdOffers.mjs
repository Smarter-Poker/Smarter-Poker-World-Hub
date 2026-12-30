/**
 * Kings Club Paid Ad Offer Classifier & Canonical Config (Dan, 2026-12-20).
 *
 * Pure Node ESM — zero external deps, safe in SSR, API routes, browser, and Node tests.
 *
 * Supported offers (payable atomically from Midway Union promo wallet):
 *   - 'chips25'  -> 25 Free Bankroll Builder Chips (no expiration; 45-day challenge eligible)
 *   - 'ticket35' -> 35 Free Tournament Ticket (30-day expiration; returns to Midway Union if unused)
 *
 * Unknown / untagged links return `null` (fail-closed — never auto-pays arbitrary amounts).
 */

export const KINGS_CLUB_AD_OFFERS = Object.freeze({
  chips25: Object.freeze({
    key: 'chips25',
    kind: 'chips',
    amount: 25,
    expiryDays: null,
    label: '25 Free Bankroll Builder Chips',
    shortLabel: '25 Chips',
    badgeLabel: '25 Free Chips',
  }),
  ticket35: Object.freeze({
    key: 'ticket35',
    kind: 'ticket',
    amount: 35,
    expiryDays: 30,
    label: '35 Free Tournament Ticket',
    shortLabel: '35 Ticket',
    badgeLabel: '35 Free Ticket',
  }),
});

export const KINGS_CLUB_AD_OFFER_DAILY_CAP = 50;

function cleanStr(raw) {
  if (Array.isArray(raw)) return cleanStr(raw[0]);
  return typeof raw === 'string' ? raw.trim() : '';
}

/**
 * Normalize an explicit offer parameter (`?offer=chips25` or `?offer=ticket35`).
 * Fails closed to `null` for any unrecognized string.
 */
export function normalizeKingsClubAdOffer(raw) {
  const val = cleanStr(raw).toLowerCase().replace(/[\s-]+/g, '_');
  if (!val) return null;
  if (
    val === 'chips25'
    || val === '25'
    || val === '25_chips'
    || val === '25chips'
    || val === 'bankroll25'
    || val === 'bankroll_25'
    || val === 'bankroll_builder'
    || val === 'bankroll_builder_25'
    || val === 'bankroll'
    || val === 'welcome_promo'
    || val === 'welcome_25'
    || val === 'welcome25'
    || val === 'welcome_chips'
  ) {
    return 'chips25';
  }
  if (
    val === 'ticket35'
    || val === '35'
    || val === '35_ticket'
    || val === '35ticket'
    || val === '35k'
    || val === 'nightly35'
    || val === 'nightly_35'
    || val === 'nightly_35k'
    || val === 'tournament35'
    || val === 'tournament_ticket_35'
    || val === 'ticket'
  ) {
    return 'ticket35';
  }
  return null;
}

/**
 * True when traffic originated from Facebook / Instagram / Meta ads or Lead Ads.
 */
export function isFacebookAcquisitionSource({
  utmSource = '',
  fbclid = '',
  isMetaLead = false,
} = {}) {
  if (isMetaLead === true) return true;
  if (cleanStr(fbclid)) return true;
  const src = cleanStr(utmSource).toLowerCase();
  return (
    src === 'fb'
    || src === 'facebook'
    || src === 'ig'
    || src === 'instagram'
    || src === 'meta'
    || src === 'fb_ads'
    || src === 'meta_ads'
    || src === 'paid_social'
  );
}

/**
 * Infer a Kings Club ad offer from explicit `offer`, Meta `adName` / `formName`,
 * or UTM campaign/content/source strings.
 *
 * Explicit `offer` always takes priority. Otherwise:
 *   - "Nightly 35K Free Ticket 4C" / "Nightly 35K Trailer" / "35 ticket" -> 'ticket35'
 *   - "Bankroll Ad 3 v10" / "25 chip" / "bankroll builder" / "welcome promo" -> 'chips25'
 *   - Any other Facebook / Meta ad or lead (e.g. "Deposit Players Mystery Bounty",
 *     "Lightning Ad 1 v10", utm_source=fb, fbclid) -> 'chips25' (25 Welcome Promo Chips,
 *     Dan 2026-12-21)
 *   - Unrelated non-Facebook strings -> null (fail-closed)
 */
export function inferKingsClubAdOfferFromCampaign({
  offer = '',
  adName = '',
  formName = '',
  utmCampaign = '',
  utmContent = '',
  utmSource = '',
  fbclid = '',
  isMetaLead = false,
} = {}) {
  const explicit = normalizeKingsClubAdOffer(offer);
  if (explicit) return explicit;

  const combined = [adName, formName, utmCampaign, utmContent]
    .map(cleanStr)
    .filter(Boolean)
    .join(' ')
    .replace(/[_-]+/g, ' ');

  if (combined) {
    // Check explicit 35 / Nightly 35K / Free Ticket phrases first when present alongside generic words.
    const matches35Ticket = /\b35k?\b|\bnightly\s*35\b|\bfree\s*ticket\b|\btournament\s*ticket\b|\bticket\s*35\b/i.test(combined);
    const matches25Bankroll = /\bbankroll(?:\s*builder|\s*ad)?\b|\b25\s*(?:free\s*)?chips?\b|\bchips?\s*25\b|\bwelcome\s*(?:promo|chips?)\b/i.test(combined);

    if (matches25Bankroll && !matches35Ticket) return 'chips25';
    if (matches35Ticket && !matches25Bankroll) return 'ticket35';
  }

  // Every Facebook / Meta ad signup that isn't explicitly a 35K tournament ticket
  // defaults to 25 Free Promo Chips (Bankroll Builder / Welcome Promo, Dan 2026-12-21).
  // Note: when only adName/formName is passed without utmSource/fbclid/isMetaLead,
  // callers check club_invite_ad_offer_map first and then default to 'chips25' so
  // explicit admin ticket35 overrides in club_invite_ad_offer_map always win.
  if (isFacebookAcquisitionSource({ utmSource, fbclid, isMetaLead })) {
    return 'chips25';
  }

  return null;
}

export function describeKingsClubAdOffer(offerType) {
  const key = normalizeKingsClubAdOffer(offerType);
  return key ? KINGS_CLUB_AD_OFFERS[key] : null;
}

const META_NUMERIC_ID_RE = /^[0-9]{8,24}$/;

/**
 * Extract a numeric Meta ad ID (8–24 digits) from an explicit `adId` or from
 * Meta's `utm_content={{ad.id}}` parameter. Rejects non-numeric strings so
 * arbitrary campaign labels never pollute `club_invite_promo_offers.ad_id`.
 */
export function extractMetaAdIdFromParams({ adId = '', utmContent = '' } = {}) {
  const explicit = cleanStr(adId);
  if (META_NUMERIC_ID_RE.test(explicit)) return explicit;
  const content = cleanStr(utmContent);
  if (META_NUMERIC_ID_RE.test(content)) return content;
  return null;
}

/**
 * Non-blocking auto-registration for newly observed Meta Website Conversion
 * creatives (numeric 8-24 digit ad_id) so duplicated ads never fall behind
 * club_invite_ad_offer_map. Uses ignoreDuplicates: true so explicit operator
 * overrides are never overwritten.
 */
export async function autoRegisterObservedMetaAd(
  supabase,
  { adId = '', offerType = '', label = '', fetchImpl = globalThis.fetch, accessToken = '' } = {},
) {
  const cleanId = extractMetaAdIdFromParams({ adId });
  let resolvedLabel = cleanStr(label);
  let normalizedOffer = normalizeKingsClubAdOffer(offerType);
  if (!cleanId || !normalizedOffer || !supabase || typeof supabase.from !== 'function') {
    return { registered: false };
  }
  // When Meta omits ad_name (or sends a numeric ID), do one bounded Graph API
  // lookup so newly launched creatives get their real name and accurate offer
  // classification (e.g. Nightly 35K -> ticket35) on Lead #1.
  const needsNameHydration = !resolvedLabel || /^\d{8,24}$/.test(resolvedLabel);
  const token = cleanStr(accessToken || (typeof process !== 'undefined' ? process.env?.META_LEADS_ACCESS_TOKEN : ''));
  if (needsNameHydration && token && typeof fetchImpl === 'function') {
    try {
      const url = `https://graph.facebook.com/v25.0/${encodeURIComponent(cleanId)}?fields=name,campaign%7Bname%7D&access_token=${encodeURIComponent(token)}`;
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(2000) });
      if (res && res.ok) {
        const body = await res.json();
        const hydratedName = cleanStr(body?.name);
        const campaignName = cleanStr(body?.campaign?.name);
        if (hydratedName) {
          resolvedLabel = hydratedName;
          const inferred = inferKingsClubAdOfferFromCampaign({
            adName: hydratedName,
            utmCampaign: campaignName,
          });
          if (inferred) normalizedOffer = inferred;
        }
      }
    } catch { /* non-blocking Graph API name hydration */ }
  }
  try {
    const table = supabase.from('club_invite_ad_offer_map');
    if (typeof table?.upsert !== 'function') return { registered: false };
    await table.upsert(
      {
        ad_or_campaign_id: cleanId,
        offer_type: normalizedOffer,
        label: (resolvedLabel || cleanId).slice(0, 160),
        source: 'auto_inferred',
      },
      { onConflict: 'ad_or_campaign_id', ignoreDuplicates: true },
    );
    return { registered: true, adId: cleanId, offerType: normalizedOffer, label: (resolvedLabel || cleanId).slice(0, 160) };
  } catch {
    return { registered: false };
  }
}

/**
 * Authoritative server-side offer resolver for `/i/[code]` and `/auth/signup`.
 *
 * Strict priority order:
 *   1. Explicit `?offer=chips25|ticket35`
 *   2. Exact row in `public.club_invite_ad_offer_map` for `[adId, utmContent, utmCampaign]`
 *      (MUST win before the generic Facebook `chips25` fallback so numeric Meta
 *      `utm_content={{ad.id}}` clicks on Nightly 35K ads resolve `ticket35`!)
 *   3. Campaign/ad-name text match (`Nightly 35K` -> `ticket35`, `Bankroll` -> `chips25`)
 *   4. Generic Facebook/Meta acquisition fallback (`utm_source=fb` / `fbclid` / numeric `adId` -> `chips25`)
 *   5. Otherwise fail-closed `{ offerType: null, offerSource: null, adId }`
 */
export async function resolveKingsClubAdOfferWithMap(
  supabase,
  {
    offer = '',
    adId = '',
    adName = '',
    formName = '',
    utmCampaign = '',
    utmContent = '',
    utmSource = '',
    fbclid = '',
    isMetaLead = false,
  } = {},
) {
  const resolvedAdId = extractMetaAdIdFromParams({ adId, utmContent });
  const explicit = normalizeKingsClubAdOffer(offer);
  if (explicit) {
    return { offerType: explicit, offerSource: 'explicit_param', adId: resolvedAdId, label: null };
  }

  const lookupKeys = [
    ...new Set(
      [resolvedAdId, cleanStr(utmContent), cleanStr(utmCampaign)]
        .filter((v) => v && v.length <= 120)
    ),
  ];

  if (supabase && typeof supabase.from === 'function' && lookupKeys.length > 0) {
    try {
      const { data } = await supabase
        .from('club_invite_ad_offer_map')
        .select('ad_or_campaign_id, offer_type, label')
        .in('ad_or_campaign_id', lookupKeys.slice(0, 6))
        .limit(5);
      const rows = Array.isArray(data) ? data : [];
      // Prefer an exact ad_id / utm_content match over a broader campaign_id match.
      const hit = lookupKeys
        .map((k) => rows.find((r) => String(r?.ad_or_campaign_id || '').trim() === k))
        .find(Boolean) || rows[0] || null;
      const mapped = normalizeKingsClubAdOffer(hit?.offer_type);
      if (mapped) {
        const hitAdId = extractMetaAdIdFromParams({ adId: hit?.ad_or_campaign_id }) || resolvedAdId;
        return {
          offerType: mapped,
          offerSource: 'ad_offer_map',
          adId: hitAdId,
          label: cleanStr(hit?.label) || null,
        };
      }
    } catch {
      /* non-blocking map lookup; fall through to pure text / source rules */
    }
  }

  const textInferred = inferKingsClubAdOfferFromCampaign({
    adName,
    formName,
    utmCampaign,
    utmContent,
  });
  if (textInferred) {
    if (resolvedAdId) {
      await autoRegisterObservedMetaAd(supabase, {
        adId: resolvedAdId,
        offerType: textInferred,
        label: adName || formName || utmCampaign || resolvedAdId,
      });
    }
    return { offerType: textInferred, offerSource: 'utm_campaign', adId: resolvedAdId, label: null };
  }

  if (resolvedAdId || isFacebookAcquisitionSource({ utmSource, fbclid, isMetaLead })) {
    if (resolvedAdId) {
      await autoRegisterObservedMetaAd(supabase, {
        adId: resolvedAdId,
        offerType: 'chips25',
        label: adName || formName || utmCampaign || resolvedAdId,
      });
    }
    return { offerType: 'chips25', offerSource: 'facebook_welcome_default', adId: resolvedAdId, label: null };
  }

  return { offerType: null, offerSource: null, adId: resolvedAdId, label: null };
}

const SAFE_ATTRIBUTION_QUERY_KEYS = Object.freeze([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'fbclid',
  'gclid',
  'ttclid',
  'rdt_cid',
]);

const SAFE_ATTR_VALUE_RE = /^[A-Za-z0-9._:@/+ -]{1,180}$/;

/**
 * Extract ONLY strictly allowlisted non-PII ad attribution & click-ID params
 * from a query object so `/i/[code]` can forward `utm_*` and `fbclid` onto
 * `/auth/signup` without ever leaking PII (`email`, `phone`, `fn`, `ln`, `p`).
 */
export function extractSafeAttributionSearch(query = {}) {
  if (!query || typeof query !== 'object') return '';
  const params = new URLSearchParams();
  for (const key of SAFE_ATTRIBUTION_QUERY_KEYS) {
    const val = cleanStr(query[key]);
    if (!val || val.length > 180 || !SAFE_ATTR_VALUE_RE.test(val)) continue;
    params.set(key, val);
  }
  return params.toString();
}

/**
 * Append allowlisted non-PII attribution parameters onto a relative `/auth/...`
 * href without overwriting any existing parameters (e.g. `invite`, `ref`, `offer`).
 */
export function appendSafeAttributionQuery(href, queryOrSearch) {
  if (typeof href !== 'string' || !href.startsWith('/') || href.startsWith('//')) return href;
  const searchStr = typeof queryOrSearch === 'string'
    ? queryOrSearch.replace(/^\?/, '').trim()
    : extractSafeAttributionSearch(queryOrSearch);
  if (!searchStr) return href;
  try {
    const url = new URL(href, 'https://smarter.poker');
    const incoming = new URLSearchParams(searchStr);
    for (const key of SAFE_ATTRIBUTION_QUERY_KEYS) {
      if (url.searchParams.has(key)) continue;
      const val = cleanStr(incoming.get(key));
      if (!val || val.length > 180 || !SAFE_ATTR_VALUE_RE.test(val)) continue;
      url.searchParams.set(key, val);
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return href;
  }
}

const CREATIVE_HOOK_PROFILES = Object.freeze({
  lightning: Object.freeze({
    key: 'lightning',
    offerType: 'chips25',
    badgeLabel: 'Fast-Fold Action · 25 Free Chips',
    step1Promise: 'Zero Waiting Between Hands. Finish Your Free Smarter.Poker Account And Verify Your Phone To Claim 25 Free Chips In KINGS CLUB.',
  }),
  mystery_bounty: Object.freeze({
    key: 'mystery_bounty',
    offerType: 'chips25',
    badgeLabel: 'Mystery Bounty · 25 Free Chips',
    step1Promise: 'Knockouts And Mystery Bounties Running Daily. Finish Your Free Smarter.Poker Account And Verify Your Phone To Claim 25 Free Chips In KINGS CLUB.',
  }),
  bankroll: Object.freeze({
    key: 'bankroll',
    offerType: 'chips25',
    badgeLabel: 'Auto-Drop: 25 Free Bankroll Builder Chips',
    step1Promise: 'Start Your Bankroll Free. Finish Your Free Smarter.Poker Account And Verify Your Phone To Auto-Receive 25 Free Bankroll Builder Chips In KINGS CLUB.',
  }),
  nightly_35k: Object.freeze({
    key: 'nightly_35k',
    offerType: 'ticket35',
    badgeLabel: 'Nightly $35K GTD · Free 35 Ticket (30 Days)',
    step1Promise: 'Your Free 35 Seat Into The Nightly $35K GTD Is Waiting. Finish Your Free Smarter.Poker Account And Verify Your Phone To Auto-Receive Your 35 Ticket In KINGS CLUB.',
  }),
});

const AD_ID_TO_HOOK_KEY = Object.freeze({
  // Original Lead Form Deposit Players campaign (active)
  '120249421009820539': 'lightning',
  '120249421040900539': 'lightning',
  '120249425747690539': 'mystery_bounty',
  '120249420838400539': 'nightly_35k',
  '120249438588260539': 'nightly_35k',
  // Cross-pollinated Deposit Players Form V4 superstars (active)
  '120249477013670539': 'bankroll',
  '120249477013680539': 'nightly_35k',
  // Original Lead Form New Leads campaign (active)
  '120249378908120539': 'lightning',
  '120249378908130539': 'lightning',
  '120249378908140539': 'bankroll',
  '120249378908150539': 'nightly_35k',
  '120249378908160539': 'nightly_35k',
  // Deposit Players campaign - Copy
  '120249467579190539': 'lightning',
  '120249467579200539': 'lightning',
  '120249467579230539': 'mystery_bounty',
  '120249467579180539': 'nightly_35k',
  '120249467579210539': 'nightly_35k',
  // New Leads campaign - Copy
  '120249467533820539': 'lightning',
  '120249467533810539': 'lightning',
  '120249467533790539': 'bankroll',
  '120249467533840539': 'nightly_35k',
  '120249467533830539': 'nightly_35k',
});

/**
 * Resolve creative-specific headline/promise copy so the signup page matches
 * the exact video ad hook the player clicked (`utm_content={{ad.id}}`).
 * Returns null when no specific creative hook matches so default promo copy applies.
 */
export function resolveKingsClubAdCreativeHook({
  adId = '',
  adName = '',
  utmContent = '',
  utmCampaign = '',
  adOffer = null,
} = {}) {
  const candidates = [cleanStr(adId), cleanStr(utmContent)].filter(Boolean);
  for (const raw of candidates) {
    if (AD_ID_TO_HOOK_KEY[raw]) {
      const hook = CREATIVE_HOOK_PROFILES[AD_ID_TO_HOOK_KEY[raw]];
      if (hook) return hook;
    }
  }
  const combined = [cleanStr(adName), cleanStr(utmContent), cleanStr(utmCampaign)].filter(Boolean).join(' ').toLowerCase();
  if (!combined) return null;
  if (/mystery|bounty/.test(combined)) return CREATIVE_HOOK_PROFILES.mystery_bounty;
  if (/lightning|hate.?waiting|fast.?fold/.test(combined)) return CREATIVE_HOOK_PROFILES.lightning;
  if ((adOffer === 'ticket35' || !adOffer) && /35k|nightly|trailer|ticket/.test(combined)) return CREATIVE_HOOK_PROFILES.nightly_35k;
  if ((adOffer === 'chips25' || !adOffer) && /bankroll/.test(combined)) return CREATIVE_HOOK_PROFILES.bankroll;
  return null;
}
