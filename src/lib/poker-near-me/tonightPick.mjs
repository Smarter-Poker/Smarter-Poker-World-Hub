/**
 * "Where should I play tonight?": one room to go to and two more behind it, each with its
 * reasons, from the game, stakes, buy-in and distance a player saved (owner order 2027-01-02).
 * Every other list in Poker Near Me sorts. This one answers.
 */
import { estimateDriveMinutes } from './constants.mjs';
import { eligibleRoom, eligibleTournament, getVenueOpenStatus, cashPicks } from './lobbyGames.mjs';
import { milesFrom } from './localDiscovery.mjs';
import { ROOM_IS_SHUT } from './usualTables.mjs';
import { holidayAt } from './holidayHours.mjs';
import { driveFrom } from './worthTheDrive.mjs';

/** The big blind a cash label names, or null. "$1/$3 NLH" is 3. */
const bigBlind = (label) => Number(String(label).match(/(\d+(?:\.\d+)?)\s*\/\s*\$?(\d+(?:\.\d+)?)/)?.[2]) || null;
const STAKES = { LOW: [0, 3], MID: [4, 5], HIGH: [6, Infinity] };
export function atMyStakes(label, stakes) {
  const range = STAKES[stakes];
  const big = bigBlind(label);
  return !range || (big !== null && big >= range[0] && big <= range[1]);
}

/** What most players mean by "a game": small no-limit first, then $2/$5, then Omaha and bigger, then the rest. */
function commonness(label) {
  const big = bigBlind(label) ?? Infinity;
  if (/NLH|No Limit Hold/i.test(label)) return big <= 3 ? 0 : big <= 5 ? 1 : 3;
  return /PLO|Pot Limit Omaha/i.test(label) && big <= 5 ? 2 : 4;
}

const money = (value) => `$${Number(value).toLocaleString('en-US')}`;
const many = (count) => `${count} Table${count === 1 ? '' : 's'}`;
const spoken = (minutes) => (minutes < 60 ? `${minutes} Min` : `${Math.floor(minutes / 60)} Hr${minutes % 60 ? ` ${minutes % 60} Min` : ''}`);
const OPEN = ['open', 'open_24h', 'closing_soon'];

function cashCandidates({ rooms, choices, favorites, center, now }) {
  return cashPicks(rooms.filter((room) => room.venue_type !== 'home_game' && !room.is_home_game && !ROOM_IS_SHUT.test(room.hours || '')
    && eligibleRoom(room, choices, favorites, now)), '', now, choices.game).flatMap(({ room, labels, status }) => {
    // Most of the players we sent there lately found no game (pickAnswers.mjs). A count from the room itself still stands.
    if (room.live_data?.often_no_game && !/ Live$/.test(status)) return [];
    const mine = labels.filter((label) => atMyStakes(label, choices.stakes)).map((label, at) => [label, at])
      .sort(([a, x], [b, y]) => commonness(a) - commonness(b) || x - y).map(([label]) => label);
    if (!mine.length) return [];
    const open = getVenueOpenStatus(room, new Date(now));
    const tables = Number(status.match(/\d+/)?.[0]) || 0;
    // A room nobody can say is open or has a game going is not an answer.
    if (open.state === 'closed' || (!tables && !OPEN.includes(open.state))) return [];
    const live = / Live$/.test(status);
    if (choices.live && !live) return [];
    const miles = milesFrom(center, room);
    const drive = estimateDriveMinutes(miles) ?? 0;
    const saved = Boolean(favorites?.[`venue-${room.id}`]);
    return [{
      kind: 'cash', key: `cash-${room.id}`, room: String(room.id), name: room.name, row: room, miles,
      href: `/hub/venues/${encodeURIComponent(room.slug || room.id)}`,
      headline: mine.slice(0, 2).join(' \u00b7 '),
      reasons: [
        live ? `${many(tables)} Going Now` : tables ? `About ${many(tables)} Going Now` : 'Lists Your Game',
        OPEN.includes(open.state) && open.label,
        `About ${spoken(drive)} Away`,
        holidayAt(room, new Date(now)) && 'Holiday Hours. Call First',
        saved && 'One Of Your Rooms',
      ].filter(Boolean),
      // Nobody told us what they play, so a game few people play is not the answer.
      score: (choices.game === 'ALL' && choices.stakes === 'ANY' ? -6 * Math.max(0, commonness(mine[0]) - 1) : 0) + 45 + Math.min(tables, 8) * 5 + (live ? 10 : 0) + (OPEN.includes(open.state) ? 8 : 0) + (saved ? 8 : 0) - drive * 0.6,
    }];
  });
}

function tournamentCandidates({ tonight, choices, favorites, center, now }) {
  return tonight.filter((entry) => !entry.row.is_home_game && eligibleTournament(entry, choices, favorites, now)).flatMap(({ row, time, at, closes }) => {
    // Null when the player could not get there before the doors close.
    const trip = driveFrom(center, row, new Date(now));
    if (!trip) return [];
    const saved = Boolean(favorites?.[`venue-${row.venue_id}`]);
    const minutes = Math.round((at - now) / 60000);
    return [{
      kind: 'tournament', key: `event-${row.id || row.venue_id + time}`, room: String(row.venue_id), name: row.venue_name, row, miles: milesFrom(center, row),
      href: `/hub/venues/${encodeURIComponent(row.venue_slug || row.venue_id)}`,
      headline: [`${time} Tournament`, Number(row.buy_in) > 0 && money(row.buy_in)].filter(Boolean).join(' \u00b7 '),
      reasons: [
        Number(row.guaranteed) > 0 && `${money(row.guaranteed)} Guaranteed`,
        closes ? `Late Registration To ${closes}` : `Starts In ${spoken(Math.max(1, minutes))}`,
        `About ${spoken(trip.drive)} Away`,
        saved && 'One Of Your Rooms',
      ].filter(Boolean),
      // A start hours away is worth less than one a player can leave for now.
      score: 48 + trip.score * 0.6 - Math.max(0, minutes - 180) * 0.05 + (saved ? 8 : 0),
    }];
  });
}

/** Up to three, best first, never the same room twice. `choices` is the player's saved game. */
export function tonightPicks({ rooms = [], tonight = [], choices, favorites, center, now = Date.now() }) {
  if (!center) return [];
  const all = [
    ...(choices.kind === 'TOURNAMENT' ? [] : cashCandidates({ rooms, choices, favorites, center, now })),
    ...(choices.kind === 'CASH' ? [] : tournamentCandidates({ tonight, choices, favorites, center, now })),
  ].filter(({ miles }) => Number.isFinite(miles)).sort((a, b) => b.score - a.score || a.miles - b.miles);
  const seen = new Set();
  return all.filter(({ room }) => !seen.has(room) && seen.add(room)).slice(0, 3);
}

/** The saved game in a few words: "Cash, NLH, $1/$2 And $1/$3". */
export function myGameLine(choices) {
  const words = [
    { CASH: 'Cash Games', TOURNAMENT: 'Tournaments' }[choices.kind] || 'Cash And Tournaments',
    { NLH: 'No Limit Hold\u2019em', PLO: 'PLO', MIXED: 'Mixed Games' }[choices.game],
    choices.kind !== 'TOURNAMENT' && { LOW: '$1/$3 And Under', MID: '$2/$5', HIGH: '$5/$10 And Up' }[choices.stakes],
    choices.kind !== 'CASH' && choices.cap > 0 && `Up To $${choices.cap}`,
  ];
  return words.filter(Boolean).join(' \u00b7 ');
}
