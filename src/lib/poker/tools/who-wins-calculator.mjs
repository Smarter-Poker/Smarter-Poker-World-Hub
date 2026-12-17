/**
 * Hold'em showdown judge: the one place a winner is decided.
 *
 * Method: each player's best five cards out of seven (two hole cards plus
 * the five-card board), ranked by the shared evaluator in exactShowdown.mjs.
 * Standard high-hand rules: suits never break ties, the ace plays low only
 * in A-2-3-4-5, and only five cards play (a sixth card is never a kicker).
 *
 * Input is refused, not guessed at, when a card is unreadable, when the
 * counts are wrong, or when the same card appears twice anywhere.
 *
 * Left out: Omaha, Short Deck and split-pot (hi-lo) games; side pots; more
 * than the listed players' hands (folded cards do not matter at showdown).
 */
import {
  parseCardList,
  rankCards,
  describeScore,
  cardLabel,
  findDuplicateCards,
  RANK_CHARS,
  SUIT_CHARS,
} from './exactShowdown.mjs';

const SUIT_SYMBOL = { s: '\u2660', h: '\u2665', d: '\u2666', c: '\u2663' };

export function cardDisplay(id) {
  return `${RANK_CHARS[id >> 2]}${SUIT_SYMBOL[SUIT_CHARS[id & 3]]}`;
}

/** The five cards (out of 5 to 7) that make the best hand, strongest first. */
export function bestFiveCards(cards) {
  const target = rankCards(cards);
  const n = cards.length;
  let pick = null;
  for (let a = 0; a < n - 4 && !pick; a++)
    for (let b = a + 1; b < n - 3 && !pick; b++)
      for (let c = b + 1; c < n - 2 && !pick; c++)
        for (let d = c + 1; d < n - 1 && !pick; d++)
          for (let e = d + 1; e < n && !pick; e++) {
            const five = [cards[a], cards[b], cards[c], cards[d], cards[e]];
            if (rankCards(five) === target) pick = five;
          }
  // Show grouped ranks first (trips before pair before kickers), then by rank.
  const count = new Map();
  for (const id of pick) count.set(id >> 2, (count.get(id >> 2) || 0) + 1);
  const wheel = (target >> 26 === 4 || target >> 26 === 8) && (target & 0x3ffffff) === 3;
  const value = (id) => (wheel && id >> 2 === 12 ? -1 : id >> 2);
  return pick.sort((x, y) => count.get(y >> 2) - count.get(x >> 2) || value(y) - value(x) || (x & 3) - (y & 3));
}

/**
 * Decide a showdown between two or more Hold'em hands on a full board.
 *
 * @param {object} spot
 * @param {string|number[]} spot.board Five board cards.
 * @param {Array<string|number[]>} spot.hands Two hole cards per player.
 * @returns {{valid:false,error:string,duplicates?:string[]}|{valid:true,...}}
 */
export function resolveHoldemShowdown({ board, hands } = {}) {
  const read = (x) => (Array.isArray(x) && x.every((c) => Number.isInteger(c)) ? { cards: x, invalid: [] } : parseCardList(x));
  const b = read(board);
  const hs = (hands || []).map(read);
  const invalid = [...b.invalid, ...hs.flatMap((h) => h.invalid)];
  if (invalid.length) {
    return { valid: false, error: `Unreadable Card: ${invalid[0]}. Use A K Q J T 9 To 2 With s h d c (For Example Ks Kd 9h 9c 2s)` };
  }
  if (b.cards.length !== 5 || hs.length < 2 || hs.some((h) => h.cards.length !== 2)) {
    return { valid: false, error: 'Enter 5 Valid Board Cards And 2 Hole Cards Per Player (E.G. Ks Kd 9h 9c 2s)' };
  }
  const dup = findDuplicateCards(b.cards, ...hs.map((h) => h.cards));
  if (dup.length) {
    return {
      valid: false,
      duplicates: dup.map(cardLabel),
      error: `Each Card Can Appear Only Once: ${dup.map(cardDisplay).join(' ')} Is Used More Than Once`,
    };
  }
  const players = hs.map((h) => {
    const seven = [...h.cards, ...b.cards];
    const score = rankCards(seven);
    const best = bestFiveCards(seven);
    const d = describeScore(score);
    return {
      holeCards: h.cards,
      holeLabels: h.cards.map(cardLabel),
      holeDisplay: h.cards.map(cardDisplay).join(' '),
      score,
      category: score >> 26,
      categoryName: d.name,
      best5: best,
      best5Labels: best.map(cardLabel),
      best5Display: best.map(cardDisplay).join(' '),
      best5Ranks: best.map((id) => RANK_CHARS[id >> 2]).join('-'),
    };
  });
  const top = Math.max(...players.map((p) => p.score));
  const winners = players.map((p, i) => (p.score === top ? i : -1)).filter((i) => i >= 0);
  return {
    valid: true,
    boardCards: b.cards,
    boardLabels: b.cards.map(cardLabel),
    boardDisplay: b.cards.map(cardDisplay).join(' '),
    players,
    winners,
    isSplit: winners.length > 1,
    winner: winners.length === 1 ? winners[0] : -1,
  };
}

/** Input convention: the scenarios the page's reference table and presets show. */
export const WHO_WINS_SCENARIOS = Object.freeze([
  Object.freeze({ id: 'counterfeit_two_pair', label: 'Counterfeited Two Pair', board: 'Ks Kd 9h 9c 2s', p1: 'As 4d', p2: '7h 7c', why: 'Board Pairs Counterfeit Pocket Sevens; Ace Kicker Plays' }),
  Object.freeze({ id: 'board_straight_chop', label: 'Board Broadway Straight', board: 'As Kd Qh Jc Ts', p1: '9s 8s', p2: 'Ah 2h', why: 'Only 5 Cards Play; Extra Pair Of Aces Does Not Count' }),
  Object.freeze({ id: 'flush_kicker', label: 'Flush Kicker Tie-Breaker', board: 'As Js 9s 4s 2d', p1: 'Ks 3c', p2: 'Qs Ts', why: 'Flushes Compare Highest Card Down From 1st To 5th' }),
  Object.freeze({ id: 'full_house_over', label: 'Full House Over Full House', board: 'Qs Qh 8d 8c Ks', p1: 'Qd 2c', p2: 'Kh Kd', why: 'Full Houses Compare The Three-Of-A-Kind Rank First' }),
  Object.freeze({ id: 'wheel_straight', label: 'Wheel A-2-3-4-5 Straight Vs Top Pair', board: 'Ac 4d 3h 2s Kd', p1: '5s 5c', p2: 'As Qs', why: 'Ace Plays Low To Complete A 5-High Straight Over One Pair' }),
]);

/** Reference rows: every "plays" string and every ruling is computed. */
export function whoWinsReferenceRows(scenarios = WHO_WINS_SCENARIOS) {
  return scenarios.map((s) => {
    const r = resolveHoldemShowdown({ board: s.board, hands: [s.p1, s.p2] });
    const verdict = r.isSplit ? 'Exact Split Pot Chop' : `Player ${r.winner + 1} Wins`;
    return {
      id: s.id,
      scenario: `${s.label} (Board: ${r.boardDisplay})`,
      p1Hand: `${r.players[0].holeDisplay} (Plays ${r.players[0].best5Ranks})`,
      p2Hand: `${r.players[1].holeDisplay} (Plays ${r.players[1].best5Ranks})`,
      p1Name: r.players[0].categoryName,
      p2Name: r.players[1].categoryName,
      winner: r.winner,
      isSplit: r.isSplit,
      ruling: `${verdict}: ${s.why}`,
    };
  });
}

export const WHO_WINS_METHOD_LINE =
  'Method: Best Five Of Seven Cards Per Player Under Standard High-Hand Rankings; Suits Never Break Ties. Not Modelled: Omaha, Short Deck, Hi-Lo, Side Pots.';
