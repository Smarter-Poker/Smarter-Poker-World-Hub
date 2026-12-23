/**
 * What the directory has on file about one poker room, in words, or nothing.
 *
 * City and state pages listed rooms with a name and a town only, while games,
 * stakes and hours sat unread on most rows, and the page's questions were
 * answered with sentences that fit any city. Everything here comes from the
 * row; a missing field gives an empty value, never a guess.
 */
const POKER_GAMES = [
  ['NLH', /^nlh$|no.?limit hold/i], ['PLO', /^plo\d?$|pot.?limit omaha/i], ['Limit Hold\'em', /^limit(?: he| hold.*)?$/i],
  ['Limit Omaha', /limit omaha/i], ['Big O', /big o/i], ['Stud', /stud/i], ['Mixed', /mixed|horse/i],
];

export function roomGames(venue) {
  const listed = (Array.isArray(venue?.games_offered) ? venue.games_offered : []).map((g) => String(g).trim());
  // Table games such as Roulette are on some rows; this is a poker page.
  return [...new Set(listed.flatMap((g) => {
    const hit = POKER_GAMES.find(([, pattern]) => pattern.test(g));
    return hit ? [hit[0]] : [];
  }))];
}

export function roomStakes(venue, limit = 3) {
  const seen = new Set();
  for (const raw of Array.isArray(venue?.stakes_cash) ? venue.stakes_cash : []) {
    const m = String(raw).match(/^\s*\$?(\d+)\s*\/\s*\$?(\d+)/);
    if (m) seen.add(`$${m[1]}/$${m[2]}`);
  }
  return [...seen].slice(0, limit);
}

const ALL_DAY = /^(?:24\s*\/\s*7|24 hours|mo-su 00:00-24:00)$/i;
export function roomHours(venue) {
  const clean = (value) => String(value ?? '').trim().slice(0, 60);
  const weekday = clean(venue?.hours_weekday);
  const weekend = clean(venue?.hours_weekend);
  if (!weekday) return '';
  if (ALL_DAY.test(weekday) && (!weekend || ALL_DAY.test(weekend))) return 'Listed As Open 24 Hours';
  return !weekend || weekend === weekday ? `Hours ${weekday}` : `Weekdays ${weekday}, Weekends ${weekend}`;
}

/** Short lines for a card, in the order a player reads them. */
export function roomFactLines(venue) {
  return [
    roomGames(venue).join(', '),
    roomStakes(venue).join(', '),
    roomHours(venue),
    venue?.has_tournaments ? 'Runs Tournaments' : '',
  ].filter(Boolean);
}

/** The directory knows more about this room than its name and address. */
export const roomHasDetails = (venue) =>
  roomGames(venue).length > 0 || roomStakes(venue).length > 0 || Boolean(roomHours(venue)) || Boolean(venue?.has_tournaments);

/** A city page is worth a search result when at least one of its rooms is. */
export const cityPageHasDetails = (venues) => (Array.isArray(venues) ? venues : []).some(roomHasDetails);
