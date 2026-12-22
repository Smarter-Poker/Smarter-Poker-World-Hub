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

/** Holds the place while the answer is on its way, or if it never comes. */
const WAITING = Object.freeze({ kind: 'arena', main: { href: ARENA, title: 'Poker Arena', detail: 'Open Your Clubs And Tables' } });

/** What the strip says. It always says something true, so the art never moves for it. */
export function gamesStrip(games, now = new Date()) {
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
  const detail = !tables ? 'Open Your Club Lobby'
    : seats ? `${many(tables, 'Table')} · ${many(seats, 'Open Seat')}` : `${many(tables, 'Table')} · Waiting List Open`;
  const when = freeBuy?.id ? startsIn(freeBuy.startsAt, now) : '';
  return {
    kind: 'club',
    main: { href: link('clubs', club.id), title: club.name || 'My Club', detail },
    ...(when ? { side: { href: link('tournaments', freeBuy.id), title: 'Next Free Buy', detail: when } } : {}),
  };
}
