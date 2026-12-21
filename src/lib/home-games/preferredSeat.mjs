// Seat numbers a player may pick as their preferred seat. The list follows the
// largest table actually open for this game, so a six-handed game never offers
// Seat 9. A preference saved at a bigger table stays listed (and selected) so
// the player can see it and change it instead of the control showing "Any Seat"
// while the stored value silently stays above the table size.

export const LARGEST_TABLE = 10;

const whole = value => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 0;
};

/** Largest table capacity, else the game's player cap, else ten. Never above ten seats. */
export function seatCapacity(tables, maxPlayers) {
  const widest = Math.max(0, ...(Array.isArray(tables) ? tables : []).map(t => whole(t?.capacity)));
  return Math.min(LARGEST_TABLE, widest || whole(maxPlayers) || LARGEST_TABLE);
}

/** `[{seat, beyond}]` in seat order; `beyond` marks a saved seat above the current size. */
export function preferredSeatChoices({ tables, maxPlayers, preferred } = {}) {
  const capacity = seatCapacity(tables, maxPlayers);
  const choices = Array.from({ length: capacity }, (_, i) => ({ seat: i + 1, beyond: false }));
  const saved = whole(preferred);
  if (saved > capacity) choices.push({ seat: saved, beyond: true });
  return choices;
}
