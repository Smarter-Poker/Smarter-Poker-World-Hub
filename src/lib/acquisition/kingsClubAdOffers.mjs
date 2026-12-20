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
 * Infer a Kings Club ad offer from explicit `offer`, Meta `adName` / `formName`,
 * or UTM campaign/content strings.
 *
 * Explicit `offer` always takes priority. Otherwise matches Dan's active Meta ads:
 *   - "Bankroll Ad 3 v10" / "25 chip" / "bankroll builder" -> 'chips25'
 *   - "Nightly 35K Free Ticket 4C" / "Nightly 35K Trailer" / "35 ticket" -> 'ticket35'
 *   - Everything else (e.g. generic Lightning Ads without offer tag) -> null
 */
export function inferKingsClubAdOfferFromCampaign({
  offer = '',
  adName = '',
  formName = '',
  utmCampaign = '',
  utmContent = '',
} = {}) {
  const explicit = normalizeKingsClubAdOffer(offer);
  if (explicit) return explicit;

  const combined = [adName, formName, utmCampaign, utmContent]
    .map(cleanStr)
    .filter(Boolean)
    .join(' ')
    .replace(/[_-]+/g, ' ');

  if (!combined) return null;

  // Check explicit 35 / Nightly 35K / Free Ticket phrases first when present alongside generic words.
  const matches35Ticket = /\b35k?\b|\bnightly\s*35\b|\bfree\s*ticket\b|\btournament\s*ticket\b|\bticket\s*35\b/i.test(combined);
  const matches25Bankroll = /\bbankroll(?:\s*builder|\s*ad)?\b|\b25\s*(?:free\s*)?chips?\b|\bchips?\s*25\b/i.test(combined);

  if (matches25Bankroll && !matches35Ticket) return 'chips25';
  if (matches35Ticket && !matches25Bankroll) return 'ticket35';
  return null;
}

export function describeKingsClubAdOffer(offerType) {
  const key = normalizeKingsClubAdOffer(offerType);
  return key ? KINGS_CLUB_AD_OFFERS[key] : null;
}
