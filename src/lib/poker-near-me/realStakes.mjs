/**
 * A room's stakes come from the games it lists, never from a guess.
 *
 * 258 of 520 rooms said "$1/$2" (some also "$1/$3" or "$2/$5") with no game beside it
 * (2027-01-02). It had been filled in at import, several of those rooms spread nothing of the
 * kind, and two hundred had their real games in our own feed all along. Real entries name the
 * game ("$1/$3 NLH"); filler never does, and that is how it is known.
 */
const NAMES_A_GAME = /[a-z]{2}/i;
const FILLER = /^\$?\d+\/\$?\d+$/;
const ORDER = { NLH: 0, PLO: 1, LHE: 2 };
const STEADY = /always|most|one or two|busier|usually|week|times|daytime/i;
const SELDOM = /once per month|rarely/i;

export const isFiller = (stakes) => Array.isArray(stakes) && stakes.length > 0 && stakes.every((one) => FILLER.test(String(one).trim())) && !stakes.some((one) => NAMES_A_GAME.test(one));

/** Up to ten labels from a room's listed games: the steady ones first chosen, Hold'em first shown. */
export function stakesFromGames(games) {
  const good = (games || []).filter((game) => /\//.test(game?.canonical?.stakesLabel || '') && !game.canonical.isBombPot && !SELDOM.test(game.runs || ''));
  const steady = (game) => (STEADY.test(game.runs || '') ? 0 : 1);
  const kind = (game) => ORDER[game.canonical.family] ?? 3;
  const shown = (a, b) => kind(a) - kind(b) || a.canonical.bigBlind - b.canonical.bigBlind;
  const chosen = [...good].sort((a, b) => steady(a) - steady(b) || shown(a, b)).slice(0, 12).sort(shown);
  return [...new Set(chosen.map((game) => game.canonical.canonicalLabel))].slice(0, 10);
}

/** [{ id, stakes }] for every room still on filler. Nothing to go on means nothing is shown. */
export function realStakes(rooms, feed) {
  const games = new Map();
  for (const entry of feed || []) {
    const id = String(entry?.venue_id ?? '');
    if (id && !games.get(id)?.length) games.set(id, entry.games || []);
  }
  return (rooms || []).filter((room) => isFiller(room.stakes_cash)).map((room) => ({ id: room.id, stakes: stakesFromGames(games.get(String(room.id))) }));
}

const UNTIL = /temporarily closed until ([A-Z][a-z]+ \d{1,2}), then (.+?)(?: \(call before you go\))?$/;

/** "... temporarily closed until January 14, then Thu-Sun 11am-2am": the hours, once that day has come. */
export function reopenedHours(hours, now = Date.now()) {
  const found = String(hours || '').match(UNTIL);
  if (!found) return null;
  const today = new Date(new Date(now).toLocaleString('en-US', { timeZone: 'America/Chicago' }));
  const day = new Date(`${found[1]} ${today.getFullYear()} 00:00`);
  if (Number.isNaN(day.getTime())) return null;
  const late = (today - day) / 86_400_000;
  // A date far ahead is this year's; one up to half a year back has passed.
  return late >= 0 && late < 183 ? found[2] : null;
}
