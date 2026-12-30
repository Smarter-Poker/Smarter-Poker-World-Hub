// The staff projection includes unapproved yes replies and two overlapping lists.
// Preserve the floor queue order, then append unmatched RSVP-only requests.
export function nightRoster(data) {
  if (!data?.ok || data.can_manage !== true || ![data.confirmed, data.offers, data.waitlist].every(Array.isArray)) {
    throw new Error('Host Roster Unavailable');
  }
  const seats = [];
  const waitlist = [];
  const included = new Set();
  const label = value => typeof value === 'string' ? value.replace(/[\r\n]+/g, ' ').trim() : '';
  for (const player of data.confirmed) {
    if (player.is_confirmed !== true) continue;
    const id = player.user_id || player.id;
    if (!id || included.has(id)) throw new Error('Invalid Roster Identity');
    included.add(id);
    const name = label(player.name) || 'Player';
    seats.push({ id, name });
    for (let i = 0; i < player.bringing_guests; i++) {
      seats.push({ id: id + ':guest:' + i, guest: true, name: label(player.guest_names?.[i]) || `Guest ${i + 1} Of ${name}` });
    }
  }
  for (const player of [...data.offers, ...data.waitlist]) {
    const id = player.user_id;
    if (!id || included.has(id)) continue;
    included.add(id);
    waitlist.push({ id, name: label(player.name) || 'Player', status: player.status || 'waiting', expires_at: player.expires_at });
  }
  return { seats, waitlist };
}

// Real tables, seats and arrivals for one game, read from the lineup (hg_board).
// `starts` is the server's instant in the game's own time zone. Players without
// a seat are listed only when their confirmed RSVP can be matched, so a request
// that was never approved is not treated as an expected arrival.
export function nightFloor(board, gameId, { roster = [], members = [] } = {}) {
  const game = Array.isArray(board?.events) ? board.events.find(event => event.id === gameId) : null;
  if (!game || !Array.isArray(game.tables)) throw new Error('Lineup Unavailable');
  const name = seat => (seat.guest && seat.ticket?.guestName) || seat.name || 'Player';
  const seats = game.tables.flatMap(table => (table.seats || []).map(seat => ({ ...seat, table: table.number })));
  const confirmed = new Set(roster.filter(player => !player.guest).map(player => player.id));
  const account = new Map(members.map(member => [member.id, member.user_id]));
  const unseated = Array.isArray(game.unassigned) ? game.unassigned : [];
  return {
    starts: game.starts || '',
    // False when some players without a seat could not be read or matched.
    complete: Array.isArray(game.unassigned) && unseated.every(player => account.has(player.member)),
    arrivals: [
      ...seats.map(seat => ({ name: name(seat), guest: Boolean(seat.guest), late: Boolean(seat.late),
        checked_in: Boolean(seat.arrival) || seat.status === 'seated' })),
      ...unseated.filter(player => confirmed.has(account.get(player.member)))
        .map(player => ({ name: player.name || 'Player', guest: false, late: false, checked_in: player.here === true })),
    ],
    running: game.tables.filter(table => table.status === 'running').map(table => ({
      id: table.id || table.number, name: 'Table ' + table.number, capacity: table.capacity,
      players: (table.seats || []).filter(seat => seat.status === 'seated')
        .map(seat => ({ id: table.number + ':' + seat.seat, name: name(seat), seatNumber: seat.seat })),
    })),
  };
}
