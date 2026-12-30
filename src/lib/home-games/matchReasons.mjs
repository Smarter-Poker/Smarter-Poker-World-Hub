// "Why This Fits" on a Home Games card: short facts, each read from the listing
// itself or from a filter the player set and this listing met. Nothing is
// scored, estimated or guessed; a fact that is not listed is left out.
import { selectedKeys } from './amenityFilters.mjs';
import { hostVerified } from './hostVerification.mjs';
import { LISTING_AMENITIES, LISTING_STYLES } from './listingOptions.mjs';
import { blindsLabel, moneyLabel } from './searchFilters.mjs';
import { buyinFits } from './savedSearchMatch.mjs';
import { TRIP_NIGHTS, tripNights, tripStakeKey } from './travelSearch.mjs';

const MATCH_REASON_LIMIT = 5;
const GAMES = { nlh: 'Hold\u2019Em', plo: 'Omaha', mixed: 'Mixed Games' };

/**
 * `game` is one browseGames result. `distance` is the card's own distance
 * label, '' when no area is set.
 */
export function matchReasons(game, { filters = {}, prefs = {}, distance = '', now = Date.now() } = {}) {
  const row = game?.row;
  if (!row) return [];
  const reasons = [];
  const nights = tripNights(filters, now);
  const dated = row.next_game_date && nights.from && row.next_game_date >= nights.from && row.next_game_date <= nights.to;
  if (dated) reasons.push(filters.tripWhen ? 'Plays ' + TRIP_NIGHTS[filters.tripWhen] : 'Plays On Your Dates');
  // In a dated or trip search the server matched the game itself; elsewhere the directory matched what the group offers.
  if (GAMES[filters.gameType]) reasons.push('Offers ' + GAMES[filters.gameType]);
  if (filters.tripStakes && tripStakeKey(row.stakes) === filters.tripStakes) reasons.push('Plays ' + blindsLabel(filters.tripStakes));
  if (prefs.maxBuyin && buyinFits(row, prefs.maxBuyin)) reasons.push(`Sit Down For ${moneyLabel(prefs.maxBuyin)} Or Less`);
  if (filters.tripCity && String(row.city || '').toLowerCase() === filters.tripCity.toLowerCase()) reasons.push('In ' + row.city);
  else if (distance) reasons.push(distance + ' Away');
  // The viewer's own friends; the count stays on the badge that already shows it.
  if (game.friends > 0) reasons.push('Friends Attending');
  if (game.soon) reasons.push('Starts Within Three Hours');
  if (row.next_game_seats_left > 0) reasons.push(`${row.next_game_seats_left} Open ${row.next_game_seats_left === 1 ? 'Seat' : 'Seats'}`);
  if (hostVerified(row)) reasons.push('Verified Host');
  const listed = new Set(Array.isArray(row.amenities) ? row.amenities : []);
  for (const key of [...selectedKeys(prefs.amenity), ...selectedKeys(prefs.style)]) {
    if (listed.has(key)) reasons.push(LISTING_AMENITIES[key] || LISTING_STYLES[key]);
  }
  return reasons.filter(Boolean).slice(0, MATCH_REASON_LIMIT);
}
