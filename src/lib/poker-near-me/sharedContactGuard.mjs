/**
 * A ROOM NEVER SHOWS ANOTHER ROOM'S ADDRESS OR PHONE (2026-11-30).
 *
 * Measured on the listed directory on 2026-11-29: fourteen rooms in nine
 * states (Par-a-Dice in East Peoria, Harrah's Philadelphia, Seneca Allegany,
 * Mardi Gras in Cross Lanes WV, Deadwood Mountain Grand, two Oregon clubs and
 * more) all carried "3000 S. Las Vegas Blvd." and (702) 676-7680, the Las
 * Vegas Strip room at that address, and four more carried The Venetian's
 * "3355 Las Vegas Blvd. South" and (702) 414-7657. A contaminated scrape had
 * copied one room's contact block onto other rows. Every "Call" and "Get
 * Directions" on those pages sent a player to the wrong casino, and the
 * location-integrity check passed them because it only compares coordinates
 * with the state.
 *
 * The rows are being corrected in the database. This is the guard that stops
 * the next contamination from reaching a player. Genuine shared values exist
 * and must survive: Horseshoe Hammond (IN) and Hollywood Casino St. Louis
 * (MO) really are both at "777 Casino Center Drive"; the two L'Auberge
 * properties both use "777 Avenue L'Auberge"; bestbet Jacksonville and St.
 * Augustine answer one corporate phone. What the guard catches is mass
 * borrowing, one room's contact block copied onto unrelated rows, so a
 * venue's address AND phone are both withheld when:
 *
 *   (a) the same normalised address and the same phone sit together on two
 *       or more listed venues in different cities (a copied block), or
 *   (b) the same normalised address sits on venues in three or more cities, or
 *   (c) the same phone sits on venues in three or more cities.
 *
 * Nobody can say from the data which of those venues the value belongs to,
 * so it is withheld from every one of them: a missing address reads "not
 * available", a borrowed one sends a player to the wrong casino.
 *
 * Pure: no runtime dependencies beyond the pure phone rule.
 */
import { nanpDigits } from './phoneNumbers.mjs';

/** Distinct cities a set of venues covers. */
function placeKey(venue) {
  const city = String(venue?.city || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const state = String(venue?.state || '').toUpperCase().trim();
  return `${city}|${state}`;
}

function cityCount(rows) {
  return new Set(rows.map(placeKey)).size;
}

export const COPIED_BLOCK_MIN_CITIES = 2;
export const SHARED_VALUE_MIN_CITIES = 3;

/**
 * The comparable form of a street address: lower case, letters and digits
 * only, with the common street-type and direction spellings folded together
 * ("3000 S. Las Vegas Blvd." and "3000 South Las Vegas Boulevard" are one
 * address). Null when the value is too short or has no street number to be
 * an address at all.
 */
export function normalizeStreetAddress(value) {
  const raw = String(value || '').toLowerCase().trim();
  if (!raw || !/\d/.test(raw)) return null;
  const words = raw
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => ({
      boulevard: 'blvd', avenue: 'ave', street: 'st', road: 'rd', drive: 'dr', highway: 'hwy',
      parkway: 'pkwy', lane: 'ln', court: 'ct', place: 'pl', suite: 'ste', north: 'n', south: 's',
      east: 'e', west: 'w',
    }[word] || word));
  const key = words.join('');
  return key.length >= 6 ? key : null;
}

/** The comparable form of a phone: its ten NANP digits, or null. */
export function normalizeContactPhone(value) {
  return nanpDigits(value);
}

function indexBy(rows, keyOf) {
  const index = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (!key) continue;
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(row);
  }
  return index;
}

/**
 * Which venues carry a borrowed address and phone (rules a-c above).
 *
 * @param venues    the rows to judge
 * @param reference the rows to compare against (default: `venues`). Pass
 *                  the whole listed set when `venues` is one page or one
 *                  venue, so a borrowed value is caught however the request
 *                  was filtered.
 * @returns Map of venue id (string) -> { reason, shared_with: ids[] }, holding
 *          only the venues whose contact details are withheld.
 */
export function findBorrowedContacts(venues = [], { reference } = {}) {
  const judged = (Array.isArray(venues) ? venues : []).filter((venue) => venue && venue.id != null);
  // One row per id: the judged row's own values decide, the reference fills
  // in every other listed venue.
  const pool = new Map();
  for (const row of [...judged, ...(Array.isArray(reference) ? reference : [])]) {
    if (row && row.id != null && !pool.has(String(row.id))) pool.set(String(row.id), row);
  }
  const rows = [...pool.values()];
  const byAddress = indexBy(rows, (row) => normalizeStreetAddress(row.address));
  const byPhone = indexBy(rows, (row) => normalizeContactPhone(row.phone));
  const byBlock = indexBy(rows, (row) => {
    const address = normalizeStreetAddress(row.address);
    const phone = normalizeContactPhone(row.phone);
    return address && phone ? `${address}|${phone}` : null;
  });

  const flagged = new Map();
  for (const venue of judged) {
    const address = normalizeStreetAddress(venue.address);
    const phone = normalizeContactPhone(venue.phone);
    const others = (group) => group.filter((row) => String(row.id) !== String(venue.id)).map((row) => row.id);
    const block = address && phone ? byBlock.get(`${address}|${phone}`) || [] : [];
    const sameAddress = address ? byAddress.get(address) || [] : [];
    const samePhone = phone ? byPhone.get(phone) || [] : [];
    let hit = null;
    if (block.length >= 2 && cityCount(block) >= COPIED_BLOCK_MIN_CITIES) {
      hit = { reason: 'address_and_phone_shared_across_cities', shared_with: others(block) };
    } else if (cityCount(sameAddress) >= SHARED_VALUE_MIN_CITIES) {
      hit = { reason: 'address_shared_across_cities', shared_with: others(sameAddress) };
    } else if (cityCount(samePhone) >= SHARED_VALUE_MIN_CITIES) {
      hit = { reason: 'phone_shared_across_cities', shared_with: others(samePhone) };
    }
    if (hit) flagged.set(String(venue.id), hit);
  }
  return flagged;
}

/**
 * Return the venues with every borrowed address and phone withheld, and a
 * count. A withheld row says so in `contact_quality`, so a page can explain
 * the gap instead of guessing.
 */
export function withholdBorrowedContacts(venues = [], { reference } = {}) {
  const list = Array.isArray(venues) ? venues : [];
  const flagged = findBorrowedContacts(list, { reference });
  if (flagged.size === 0) return { venues: list, withheld: 0 };
  const out = list.map((venue) => {
    const conflict = venue && venue.id != null ? flagged.get(String(venue.id)) : null;
    if (!conflict) return venue;
    return {
      ...venue,
      address: null,
      phone: null,
      contact_quality: { status: 'withheld', fields: ['address', 'phone'], reason: conflict.reason },
    };
  });
  return { venues: out, withheld: flagged.size };
}
