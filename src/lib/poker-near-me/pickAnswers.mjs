/**
 * Was "Where To Play" right? A player we sent to a room is asked once whether the game was
 * running. No one player can take a room off the list: it takes three, and most of those asked.
 */
export const PICK_DAYS = 30;
const NEED_PLAYERS = 3;
const MOSTLY = 0.6;

/** Ids of rooms where most of the players we sent lately found no game. Each player counts once, by their latest answer. */
export function roomsThatMiss(rows) {
  const rooms = new Map();
  for (const row of [...(rows || [])].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))) {
    const id = String(row.venue_id);
    if (!rooms.has(id)) rooms.set(id, new Map());
    rooms.get(id).set(row.user_id, row.was_running === true);
  }
  return new Set([...rooms].filter(([, players]) => {
    const no = [...players.values()].filter((ran) => !ran).length;
    return no >= NEED_PLAYERS && no / players.size >= MOSTLY;
  }).map(([id]) => id));
}
