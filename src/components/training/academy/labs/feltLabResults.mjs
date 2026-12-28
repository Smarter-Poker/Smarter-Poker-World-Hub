// Score vectors are ordered by hand strength. Expand grouped ranks so the
// learner can see the first differing card even on a paired or four-flush board.
const ranks = '23456789TJQKA';
export function bestFiveRanks([category, first, ...rest]) {
  let values;
  if ([4, 8, 9].includes(category)) {
    values = [0, 1, 2, 3, 4].map(offset => first - offset === 1 ? 14 : first - offset);
  } else {
    const counts = { 1: [2], 2: [2, 2], 3: [3], 6: [3, 2], 7: [4] }[category] || [];
    values = [first, ...rest].flatMap((rank, i) => Array(counts[i] || 1).fill(rank));
  }
  return values.map(value => ranks[value - 2]).join('-');
}

// In these high-only button games the first tied seat clockwise from the
// button receives the first odd chip. Do this independently of hero identity.
export function splitFeltPot(pot, winners, hand) {
  const seats = hand.seats || ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
  const button = seats.indexOf(hand.buttonPos || 'BTN');
  const seatOf = { hero: hand.heroPos, villain: hand.villainPos };
  for (const player of hand.others || []) seatOf[player.id] = player.pos;
  const distance = id => (seats.indexOf(seatOf[id]) - button - 1 + seats.length) % seats.length;
  const order = [...winners].sort((a,b) => distance(a) - distance(b));
  return Object.fromEntries(order.map((id,i) => [
    id, Math.floor(pot / winners.length) + (i < pot % winners.length ? 1 : 0),
  ]));
}
