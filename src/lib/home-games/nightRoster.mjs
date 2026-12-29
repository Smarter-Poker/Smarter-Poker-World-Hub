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
      seats.push({ id: id + ':guest:' + i, name: label(player.guest_names?.[i]) || `Guest ${i + 1} Of ${name}` });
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
