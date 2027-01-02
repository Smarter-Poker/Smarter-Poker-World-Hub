/**
 * Which charity events a person may see (2027-01-02).
 *
 * A row in growth_charity_events is shown when its own organizer made it or took it over
 * (listing_origin 'organizer_verified'). Rows marked 'public_unclaimed' were written by our own
 * harvester out of news headlines: no organizer, no date, and figures nobody stated. They are never
 * shown, reserved, sponsored, drawn or exported. Every public read of the table asks this file.
 */
export const SHOWN_LISTING_ORIGIN = 'organizer_verified';

export function onlyShownCharityListings(query) {
  return query.eq('is_public', true).eq('listing_origin', SHOWN_LISTING_ORIGIN);
}

/** The same rule for a raw /rest/v1 address. */
export const SHOWN_CHARITY_LISTING_REST_FILTER = `is_public=eq.true&listing_origin=eq.${SHOWN_LISTING_ORIGIN}`;

export function isHeadlineListing(row) {
  return row?.listing_origin === 'public_unclaimed';
}

/** A table code is public on its own (QR code, flyer, clock), so those doors ask about the code. */
export async function isHeadlineListingCode(adm, code) {
  const tableCode = String(code || '').trim().toUpperCase();
  if (!tableCode.startsWith('CH-')) return false;
  const { data, error } = await adm
    .from('growth_charity_events')
    .select('listing_origin')
    .eq('table_code', tableCode)
    .limit(1);
  return !error && isHeadlineListing(Array.isArray(data) ? data[0] : data);
}

/** A figure is shown when somebody stated it, and is null otherwise. Never a default. */
export function statedDollars(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

export function formatStatedDollars(value) {
  const amount = statedDollars(value);
  return amount === null ? '' : `$${amount.toLocaleString('en-US')}`;
}
