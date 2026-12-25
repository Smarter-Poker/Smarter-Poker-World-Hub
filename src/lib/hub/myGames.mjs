// What a player can do right now, in one or two taps: the seat they still hold,
// their own club with its live tables, or the way into a first club.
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

const clubDetail = (tables, seats) => (!tables ? 'Open Your Club Lobby'
  : seats ? `${many(tables, 'Table')} · ${many(seats, 'Open Seat')}` : `${many(tables, 'Table')} · Waiting List Open`);

/** Holds the place while the answer is on its way, or if it never comes. */
const WAITING = Object.freeze({ kind: 'arena', main: { href: ARENA, title: 'Poker Arena', detail: 'Open Your Clubs And Tables' } });

/** What the strip says on its own. It always says something true, so the art never moves for it. */
function automatic(games, now) {
  if (!games || typeof games !== 'object') return WAITING;
  const { club, seat, freeBuy } = games;
  if (seat?.id) {
    return { kind: 'seat', main: { href: link('table', seat.id), title: 'Back To Your Table', detail: seat.name || 'Your Seat Is Waiting' } };
  }
  if (!club?.id) {
    return { kind: 'join', main: { href: `${ARENA}/clubs-list?join=true`, title: 'Join Your First Club', detail: 'Have A Club Code? Start Here' } };
  }
  const tables = some(games.tables);
  const seats = some(games.seats);
  const when = freeBuy?.id ? startsIn(freeBuy.startsAt, now) : '';
  return {
    kind: 'club',
    main: { href: link('clubs', club.id), title: club.name || 'My Club', detail: clubDetail(tables, seats) },
    ...(when ? { side: { href: link('tournaments', freeBuy.id), title: 'Next Free Buy', detail: when } } : {}),
  };
}

/** One box the player chose. A club they have since left is no longer theirs to show. */
function chosen(place, games) {
  if (!place) return null;
  if (place.kind !== 'club') return { href: place.href, title: place.label, detail: place.kind === 'page' ? 'Visit Page' : 'Open Now' };
  const id = place.id.slice('club:'.length);
  if (Array.isArray(games?.clubs) && !games.clubs.some(club => club.id === id)) return null;
  const live = games?.club?.id === id;
  return { href: place.href, title: place.label, detail: live ? clubDetail(some(games.tables), some(games.seats)) : 'Open Your Club Lobby' };
}

/** The strip with the player's own choices. A seat they still hold always comes first. */
export function gamesStrip(games, now = new Date(), { left = null, right = null } = {}) {
  const auto = automatic(games, now);
  const mine = auto.kind === 'seat' ? null : chosen(left, games);
  const second = right === 'none' ? null : chosen(right, games);
  if (!mine && !second && right !== 'none') return auto;
  const side = right === 'none' ? null : second ?? auto.side;
  return { kind: auto.kind, custom: Boolean(mine || second), main: mine ?? auto.main, ...(side ? { side } : {}) };
}
