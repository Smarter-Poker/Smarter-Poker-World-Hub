/**
 * Rooms whose facts nobody has checked for too long, or that are missing one a player needs.
 * A nine-month-old schedule once sat on four room pages until somebody scrolled past it
 * (2027-01-01). Staff see the list; the daily watch raises an alert when it grows.
 */
export const CHECK_EVERY_DAYS = 90;
export const TOO_MANY_OVERDUE = 0.2;
export const ROOM_TYPES = ['casino', 'card_room', 'poker_club', 'charity'];
export const ROOM_FACTS = 'id, name, city, state, hours, phone, stakes_cash, last_verified_at';
const DAY = 86_400_000;

function missingFrom(room) {
  return [!String(room.hours || '').trim() && 'Hours', !String(room.phone || '').trim() && 'Phone',
    !(Array.isArray(room.stakes_cash) && room.stakes_cash.length) && 'Stakes'].filter(Boolean);
}

/** { total, overdue, missing, rooms } with the longest unchecked first. */
export function roomsDue(rooms, now = Date.now(), limit = 100) {
  const listed = (rooms || []).map((room) => {
    const at = Date.parse(room.last_verified_at || '');
    return { id: room.id, name: room.name, place: [room.city, room.state].filter(Boolean).join(', '),
      days: Number.isFinite(at) ? Math.max(0, Math.floor((now - at) / DAY)) : null, missing: missingFrom(room) };
  });
  const late = (room) => room.days === null || room.days >= CHECK_EVERY_DAYS;
  const due = listed.filter((room) => late(room) || room.missing.length);
  return { total: listed.length, overdue: listed.filter(late).length, missing: listed.filter((room) => room.missing.length).length,
    rooms: due.sort((a, b) => (b.days ?? Infinity) - (a.days ?? Infinity) || b.missing.length - a.missing.length).slice(0, limit) };
}
