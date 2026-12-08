/**
 * Poker Room Passport & Check-In Milestones Calculator.
 * Computes unique rooms visited, unique states played, total check-ins, and
 * earned milestone badges from verified player check-ins or saved rooms.
 */

export const PASSPORT_MILESTONES = [
  { id: 'first-table', label: 'First Table', requirement: '1+ Check-In', test: (s) => s.totalCheckins >= 1 },
  { id: 'room-explorer', label: 'Room Explorer', requirement: '3+ Rooms', test: (s) => s.uniqueRooms >= 3 },
  { id: 'grinder-5', label: '5 Rooms Played', requirement: '5+ Rooms', test: (s) => s.uniqueRooms >= 5 },
  { id: 'veteran-10', label: '10 Rooms Played', requirement: '10+ Rooms', test: (s) => s.uniqueRooms >= 10 },
  { id: 'road-warrior', label: 'Road Warrior', requirement: '3+ States', test: (s) => s.uniqueStates >= 3 },
  { id: 'coast-to-coast', label: 'Coast To Coast', requirement: '5+ States', test: (s) => s.uniqueStates >= 5 },
];

export function computePokerPassport(checkins = [], venuesById = new Map()) {
  const rows = Array.isArray(checkins) ? checkins : [];
  const roomIds = new Set();
  const states = new Set();
  const rooms = [];
  const lookup = venuesById instanceof Map ? venuesById : new Map(Object.entries(venuesById || {}));

  for (const row of rows) {
    if (!row || row.venue_id == null) continue;
    const vid = String(row.venue_id);
    const meta = lookup.get(vid) || lookup.get(Number(vid)) || null;
    const state = String(row.state || meta?.state || '').trim().toUpperCase();
    if (state && state.length === 2) states.add(state);
    if (!roomIds.has(vid)) {
      roomIds.add(vid);
      rooms.push({
        id: row.venue_id,
        name: row.venue_name || meta?.name || `Room #${vid}`,
        city: row.city || meta?.city || '',
        state: state || '',
        slug: meta?.slug || null,
      });
    }
  }

  const stats = {
    totalCheckins: rows.length,
    uniqueRooms: roomIds.size,
    uniqueStates: states.size,
    statesList: [...states].sort(),
    rooms,
  };

  const badges = PASSPORT_MILESTONES.map((m) => ({
    id: m.id,
    label: m.label,
    requirement: m.requirement,
    earned: Boolean(m.test(stats)),
  }));

  return {
    ...stats,
    badges,
    earnedCount: badges.filter((b) => b.earned).length,
  };
}
