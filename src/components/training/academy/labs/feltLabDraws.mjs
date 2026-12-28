import { hitOnTurn, hitOnRiver, priceOfCall } from '../../../../lib/learn/pokerMath.js';

// One-card completions from the learner's perspective. Never inspect hidden
// cards or count a rank twice when straight and flush draws overlap.
const runs = Array.from({ length: 10 }, (_, i) => 'A23456789TJQKA'.slice(i, i + 5));
export function feltDraw(hero, board, category) {
  if (board.length !== 3 && board.length !== 4) return { outs: 0, label: '' };
  const cards = [...hero, ...board];
  const ranks = new Set(cards.map(c => c.rank));
  const flush = category < 5 && hero.some(({ suit }) => cards.filter(c => c.suit === suit).length === 4);
  const missing = new Set();
  if (category < 4) {
    for (const run of runs) {
      const needed = [...run].filter(rank => !ranks.has(rank));
      // Completing a straight entirely on the board is not a private draw.
      if (needed.length === 1 && hero.some(c => run.includes(c.rank) && !board.some(b => b.rank === c.rank))) {
        missing.add(needed[0]);
      }
    }
  }
  const outs = (flush ? 9 : 0) + missing.size * (flush ? 3 : 4);
  if (outs) {
    const label = flush ? (missing.size ? 'Straight or flush' : 'Flush') : 'Straight';
    return { outs, label };
  }
  if (category === 1 && hero[0].rank === hero[1].rank) return { outs: 2, label: 'Set' };
  if (category === 0) {
    const value = c => '23456789TJQKA'.indexOf(c.rank);
    const top = Math.max(...board.map(value));
    const overs = hero.filter(c => value(c) > top);
    if (overs.length) return { outs: 3 * overs.length, label: 'Pair an overcard' };
  }
  return { outs: 0, label: '' };
}

export function feltCallGuide(street, call, pot, outs) {
  const nextCard = street === 'flop' ? hitOnTurn : street === 'turn' ? hitOnRiver : null;
  return {
    call,
    price: call > 0 ? priceOfCall(call, pot) : 0,
    hit: nextCard && outs > 0 ? nextCard(outs) : null,
  };
}

// A pot-size raise first calls, then raises by that new pot. Buttons show
// the total for the street, including any blind the player already posted.
export function potFractionTotal(pot, posted, wager, fraction) {
  const target = posted + wager.call + Math.round((pot + wager.call) * fraction);
  return Math.min(wager.maximum, Math.max(wager.minimum, target));
}

// A flopped set has seven ways to make a full house or quads immediately.
// If it misses, the turn card creates three additional river outs.
export function exerciseDrawChance({ street, cleanOuts, riverOutsAfterMiss = cleanOuts }) {
  if (street === 'turn') return hitOnRiver(cleanOuts);
  return 1 - (1 - hitOnTurn(cleanOuts)) * (1 - hitOnRiver(riverOutsAfterMiss));
}
