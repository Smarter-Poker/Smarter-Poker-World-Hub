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
    return { offerType: textInferred, offerSource: 'utm_campaign', adId: resolvedAdId, label: null };
  }

  if (resolvedAdId || isFacebookAcquisitionSource({ utmSource, fbclid, isMetaLead })) {
    return { offerType: 'chips25', offerSource: 'facebook_welcome_default', adId: resolvedAdId, label: null };
  }

  return { offerType: null, offerSource: null, adId: resolvedAdId, label: null };
}
