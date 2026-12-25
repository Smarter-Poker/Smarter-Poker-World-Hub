// What a player can do right now, in one or two taps: the seat they still hold,
// their own club with its live tables, or the way into a first club.
import { countedAs } from './shortcuts.mjs';

const ARENA = '/hub/club-arena';
const some = value => Math.max(0, Math.floor(Number(value)) || 0);
const many = (count, one) => `${count.toLocaleString('en-US')} ${one}${count === 1 ? '' : 's'}`;
const link = (path, id) => `${ARENA}/${path}/${encodeURIComponent(id)}`;

/** '1:30 PM' today, 'Tomorrow 1:30 AM' after midnight, 'In 12 Minutes' when close. */
export function startsIn(startsAt, now = new Date()) {
  const start = new Date(startsAt);
  const minutes = Math.ceil((start - now) / 60000);
  if (!Number.isFinite(minutes) || minutes <= 0) return '';
  if (minutes < 60) return `In ${many(minutes, 'Minute')}`;
  const clock = start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return start.toDateString() === now.toDateString() ? clock : `Tomorrow ${clock}`;
}

// Tables a club shares with its union are said to be the union's.
const clubDetail = ({ tables, seats, unionTables }) => {
  const count = some(tables);
  if (!count) return 'Open Your Club Lobby';
  const shown = some(unionTables) >= count ? many(count, 'Union Table') : many(count, 'Table');
  return some(seats) ? `${shown} · ${many(some(seats), 'Open Seat')}` : `${shown} · Waiting List Open`;
};
const liveAt = (games, id) => games?.live?.[id] ?? (games?.club?.id === id ? games : {});

/** Holds the place while the answer is on its way, or if it never comes. */
const WAITING = Object.freeze({ kind: 'arena', main: { href: ARENA, title: 'Poker Arena', detail: 'Open Your Clubs And Tables' } });

/** The tournament this player is in, and how soon it needs them. */
function tournament(entered, now) {
  if (!entered?.id) return null;
  const minutes = entered.live ? 0 : (new Date(entered.startsAt) - now) / 60000;
  if (Number.isNaN(minutes)) return null;
  const when = entered.live ? '' : startsIn(entered.startsAt, now);
  return {
    minutes, href: link('tournaments', entered.id), title: 'Your Tournament',
    detail: entered.live ? 'Playing Now' : when ? `Starts ${when}` : 'Starting Now',
  };
}
const box = ({ href, title, detail }) => ({ href, title, detail });
const cashOuts = (requests, count) => ({ href: `${link('clubs', requests.clubId)}/cashier`, title: 'Cash Out Requests', detail: count ? `${count} Waiting` : 'None Waiting' });

/** What the strip says on its own. It always says something true, so the art never moves for it. */
function automatic(games, now) {
  if (!games || typeof games !== 'object') return WAITING;
  const { club, seat, freeBuy, requests } = games;
  const entry = tournament(games.entered, now);
  if (seat?.id) {
    return { kind: 'seat', main: { href: link('table', seat.id), title: 'Back To Your Table', detail: seat.name || 'Your Seat Is Waiting' } };
  }
  const home = club?.id
    ? { href: link('clubs', club.id), title: club.name || 'My Club', detail: clubDetail(liveAt(games, club.id)) }
    : { href: `${ARENA}/clubs-list?join=true`, title: 'Join Your First Club', detail: 'Have A Club Code? Start Here' };
  const waiting = some(requests?.toMe) && requests.clubId ? cashOuts(requests, some(requests.toMe)) : null;
  // Inside the hour the tournament leads and the club moves over for it.
  if (entry && entry.minutes <= 60) return { kind: 'tournament', main: box(entry), side: waiting ?? home };
  const when = freeBuy?.id ? startsIn(freeBuy.startsAt, now) : '';
  const side = waiting ?? (entry && box(entry)) ?? (club?.id && when ? { href: link('tournaments', freeBuy.id), title: 'Next Free Buy', detail: when } : null);
  return { kind: club?.id ? 'club' : 'join', main: home, ...(side ? { side } : {}) };
}

/** One box the player chose. A club they have left, or a page that is gone, is not shown. */
function chosen(place, games) {
  const found = chosenBox(place, games);
  return found && { ...found, counted: countedAs(place.id) };
}
function chosenBox(place, games) {
  if (!place || place.gone) return null;
  if (place.kind === 'requests') return games?.requests?.clubId ? cashOuts(games.requests, some(games.requests.waiting)) : null;
  if (place.kind !== 'club') {
    const quiet = { page: 'Visit Page', room: 'Visit Room', player: 'Visit Profile' }[place.kind] ?? 'Open Now';
    return { href: place.href, title: place.label, detail: place.activity?.long ?? quiet };
  }
  const id = place.id.slice('club:'.length);
  if (Array.isArray(games?.clubs) && !games.clubs.some(club => club.id === id)) return null;
  return { href: place.href, title: place.label, detail: clubDetail(liveAt(games, id)) };
}

// A chosen box keeps its place until the player is needed at a table.
const NEEDED_MINUTES = 15;

/** The strip with the player's own choices. A held seat, or a tournament about to start, comes first. */
export function gamesStrip(games, now = new Date(), { left = null, right = null } = {}) {
  const auto = automatic(games, now);
  const needed = auto.kind === 'seat' || (auto.kind === 'tournament' && tournament(games.entered, now).minutes <= NEEDED_MINUTES);
  const mine = needed ? null : chosen(left, games);
  const second = right === 'none' ? null : chosen(right, games);
  if (!mine && !second && right !== 'none') return auto;
  // The tournament never disappears because its box was taken.
  const own = mine && auto.kind === 'tournament' ? auto.main : auto.side;
  const side = right === 'none' ? null : second ?? own;
  return { kind: auto.kind, custom: Boolean(mine || second), main: mine ?? auto.main, ...(side ? { side } : {}) };
}
