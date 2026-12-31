import { blindPair, stateCode } from './adFacts.mjs';

// Before an imported ad is published, compare it with the games hosts already
// list here. Only public group facts are read. A match is a prompt for staff,
// never proof that two games are the same.
const plain = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const place = row => plain(row.city) + '|' + (stateCode(row.state) || plain(row.state));

// Mixed, tournament and unknown types could be any game, so they never rule
// a match out.
const games = { nlh: 'nlh', nlhe: 'nlh', holdem: 'nlh', plo: 'plo', plo5: 'plo5', plo6: 'plo6', plo8: 'plo8', bigo: 'bigo', stud: 'stud' };
const gameKey = value => games[plain(value).replace(/ /g, '')] || null;

function differs(a, b) { return a != null && b != null && String(a) !== String(b); }

export function duplicateMatches(listing, groups) {
  const game = gameKey(listing.game_type);
  const stakes = blindPair(listing.stakes);
  return groups.filter(group => group.is_active === true && group.is_private === false && place(group) === place(listing)
      && !differs(game, gameKey(group.default_game_type)) && !differs(stakes, blindPair(group.default_stakes)))
    .map(({ id, name, city, state, default_game_type, default_stakes }) => ({
      id, name, city, state, game: default_game_type || null, stakes: default_stakes || null,
      certain: game != null && game === gameKey(default_game_type) && stakes != null && String(stakes) === String(blindPair(default_stakes)),
    }))
    .sort((a, b) => b.certain - a.certain || String(a.name).localeCompare(String(b.name)));
}

/** Matches per listing id. Throws when the groups cannot be read. */
export async function findDuplicates(db, listings) {
  const cities = [...new Set(listings.map(row => row.city.trim().toLowerCase()))];
  const answers = await Promise.all(cities.map(async city => {
    const { data, error } = await db.from('commander_home_groups')
      .select('id,name,city,state,default_game_type,default_stakes,is_active,is_private')
      .ilike('city', city).eq('is_active', true).eq('is_private', false).is('inactivity_hidden_sent_at', null).order('id').limit(1000);
    if (error || !Array.isArray(data)) throw error || Error('Duplicate Check Unavailable');
    return data;
  }));
  const groups = answers.flat();
  return new Map(listings.map(row => [row.id, duplicateMatches(row, groups)]));
}

// Staff must have seen every group that matches now, not only those that
// matched when the page was opened.
export const allAcknowledged = (matches, acknowledged) =>
  matches.every(match => Array.isArray(acknowledged) && acknowledged.includes(match.id));
