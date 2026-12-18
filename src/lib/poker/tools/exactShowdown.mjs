/**
 * Exact showdown mathematics: one evaluator and one enumerator.
 *
 * Every calculator that needs "who wins" or "how often does this hand win"
 * imports this module, so the matchup pages, the who-wins judge, the
 * multiway side-pot calculator and the Omaha draw calculator all read the
 * same ranking and the same runouts.
 *
 * Nothing here is sampled unless a function says "MonteCarlo" in its name.
 * Enumerators walk every remaining board. The evaluator is the standard
 * high-hand ranking (straight flush, quads, full house, flush, straight,
 * trips, two pair, pair, high card) with the wheel A-2-3-4-5. Short Deck
 * (6+) uses a 36-card deck, the wheel A-6-7-8-9, and ranks a flush above a
 * full house.
 *
 * Cards are integers 0..51: rank index (0 = deuce .. 12 = ace) * 4 + suit
 * index (0 spades, 1 hearts, 2 diamonds, 3 clubs).
 */

export const RANK_CHARS = '23456789TJQKA';
export const SUIT_CHARS = 'shdc';
const SUIT_SYMBOLS = { '\u2660': 's', '\u2665': 'h', '\u2666': 'd', '\u2663': 'c' };
const RANK_WORDS = ['Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King', 'Ace'];
const RANK_PLURALS = ['Twos', 'Threes', 'Fours', 'Fives', 'Sixes', 'Sevens', 'Eights', 'Nines', 'Tens', 'Jacks', 'Queens', 'Kings', 'Aces'];

/** Parse one card ("As", "10d", "Td", "A♠"). Returns 0..51 or -1. */
export function parseCard(text) {
  if (typeof text !== 'string') return -1;
  let t = text.trim();
  if (t.length < 2) return -1;
  let suit = t.slice(-1);
  suit = SUIT_SYMBOLS[suit] || suit.toLowerCase();
  let rank = t.slice(0, -1).toUpperCase();
  if (rank === '10') rank = 'T';
  const r = rank.length === 1 ? RANK_CHARS.indexOf(rank) : -1;
  const s = SUIT_CHARS.indexOf(suit);
  if (r < 0 || s < 0) return -1;
  return r * 4 + s;
}

/**
 * Parse a list of cards. Accepts "As,Kh", "As Kh", "AsKh", "10d 9d" and
 * arrays. Tokens that are not cards are returned in `invalid`.
 */
export function parseCardList(input) {
  const cards = [];
  const invalid = [];
  if (input == null) return { cards, invalid, duplicates: [] };
  const text = Array.isArray(input) ? input.join(' ') : String(input);
  const tokens = text.match(/(10|[2-9TJQKAtjqka])\s*[shdcSHDC\u2660\u2665\u2666\u2663]|[^\s,]+/g) || [];
  for (const token of tokens) {
    const id = parseCard(token.replace(/\s+/g, ''));
    if (id < 0) invalid.push(token);
    else cards.push(id);
  }
  const seen = new Set();
  const duplicates = [];
  for (const id of cards) {
    if (seen.has(id)) duplicates.push(id);
    seen.add(id);
  }
  return { cards, invalid, duplicates };
}

export function cardLabel(id) {
  const r = RANK_CHARS[id >> 2];
  return `${r === 'T' ? '10' : r}${SUIT_CHARS[id & 3]}`;
}

/** Cards that appear more than once across any number of card arrays. */
export function findDuplicateCards(...groups) {
  const seen = new Set();
  const dup = new Set();
  for (const group of groups) {
    for (const id of group || []) {
      if (seen.has(id)) dup.add(id);
      seen.add(id);
    }
  }
  return [...dup];
}

// ── 13-bit rank-mask tables ────────────────────────────────────────────────
const HI = new Int8Array(8192);
const POP = new Uint8Array(8192);
const STRAIGHT = new Int8Array(8192); // high rank index of the best straight, or -1
const STRAIGHT_SHORT = new Int8Array(8192);
const TOP5 = new Uint16Array(8192);
const TOP3 = new Uint16Array(8192);
const TOP2 = new Uint16Array(8192);
function buildTables() {
  HI[0] = -1;
  for (let m = 1; m < 8192; m++) {
    HI[m] = 31 - Math.clz32(m);
    POP[m] = POP[m >> 1] + (m & 1);
  }
  const top = (m, n) => {
    let out = 0;
    let rest = m;
    for (let i = 0; i < n && rest; i++) {
      const b = 1 << HI[rest];
      out |= b;
      rest ^= b;
    }
    return out;
  };
  for (let m = 0; m < 8192; m++) {
    TOP5[m] = top(m, 5);
    TOP3[m] = top(m, 3);
    TOP2[m] = top(m, 2);
    let s = -1;
    for (let h = 12; h >= 4; h--) {
      if (((m >> (h - 4)) & 31) === 31) { s = h; break; }
    }
    let shortS = s;
    if (s < 0 && (m & 0x100f) === 0x100f) s = 3; // A-2-3-4-5
    if (shortS < 0 && (m & 0x10f0) === 0x10f0) shortS = 7; // A-6-7-8-9
    STRAIGHT[m] = s;
    STRAIGHT_SHORT[m] = shortS;
  }
}
buildTables();

const CAT_SHIFT = 26;
export const CATEGORY = Object.freeze({
  HIGH_CARD: 0, PAIR: 1, TWO_PAIR: 2, TRIPS: 3, STRAIGHT: 4, FLUSH: 5, FULL_HOUSE: 6, QUADS: 7, STRAIGHT_FLUSH: 8,
});

/**
 * Rank the best five-card hand inside four suit masks (5 to 7 cards).
 * Higher is better; equal means a split. `shortDeck` swaps the flush and
 * full-house order and uses the A-6-7-8-9 wheel.
 */
export function rankSuitMasks(s0, s1, s2, s3, shortDeck = false) {
  const straightTable = shortDeck ? STRAIGHT_SHORT : STRAIGHT;
  const flushCat = shortDeck ? 6 : 5;
  const fullCat = shortDeck ? 5 : 6;
  let flushMask = 0;
  if (POP[s0] >= 5) flushMask = s0;
  else if (POP[s1] >= 5) flushMask = s1;
  else if (POP[s2] >= 5) flushMask = s2;
  else if (POP[s3] >= 5) flushMask = s3;
  if (flushMask) {
    const sf = straightTable[flushMask];
    if (sf >= 0) return (8 << CAT_SHIFT) | sf;
  }
  const any = s0 | s1 | s2 | s3;
  const quads = s0 & s1 & s2 & s3;
  if (quads) {
    const q = HI[quads];
    return (7 << CAT_SHIFT) | (q << 4) | HI[any ^ (1 << q)];
  }
  const ge3 = (s0 & s1 & s2) | (s0 & s1 & s3) | (s0 & s2 & s3) | (s1 & s2 & s3);
  const ge2 = (s0 & s1) | (s0 & s2) | (s0 & s3) | (s1 & s2) | (s1 & s3) | (s2 & s3);
  let full = 0;
  if (ge3) {
    const t = HI[ge3];
    const rest = ge2 ^ (1 << t);
    if (rest) full = (fullCat << CAT_SHIFT) | (t << 4) | HI[rest];
  }
  const flush = flushMask ? (flushCat << CAT_SHIFT) | TOP5[flushMask] : 0;
  if (full || flush) return full > flush ? full : flush;
  const st = straightTable[any];
  if (st >= 0) return (4 << CAT_SHIFT) | st;
  if (ge3) {
    const t = HI[ge3];
    return (3 << CAT_SHIFT) | (t << 13) | TOP2[any ^ (1 << t)];
  }
  if (ge2) {
    const p1 = HI[ge2];
    const rest = ge2 ^ (1 << p1);
    if (rest) {
      const p2 = HI[rest];
      return (2 << CAT_SHIFT) | (p1 << 8) | (p2 << 4) | HI[any ^ (1 << p1) ^ (1 << p2)];
    }
    return (1 << CAT_SHIFT) | (p1 << 13) | TOP3[any ^ (1 << p1)];
  }
  return TOP5[any];
}

/** Rank the best five-card hand among 5 to 7 cards. */
export function rankCards(cards, shortDeck = false) {
  const s = [0, 0, 0, 0];
  for (let i = 0; i < cards.length; i++) s[cards[i] & 3] |= 1 << (cards[i] >> 2);
  return rankSuitMasks(s[0], s[1], s[2], s[3], shortDeck);
}

/** Omaha: best hand using exactly two hole cards and exactly three board cards. */
export function rankOmaha(hole, board) {
  let best = -1;
  const nb = board.length;
  for (let a = 0; a < hole.length - 1; a++) {
    for (let b = a + 1; b < hole.length; b++) {
      const h = [0, 0, 0, 0];
      h[hole[a] & 3] |= 1 << (hole[a] >> 2);
      h[hole[b] & 3] |= 1 << (hole[b] >> 2);
      for (let i = 0; i < nb - 2; i++) {
        for (let j = i + 1; j < nb - 1; j++) {
          for (let k = j + 1; k < nb; k++) {
            const s = [h[0], h[1], h[2], h[3]];
            s[board[i] & 3] |= 1 << (board[i] >> 2);
            s[board[j] & 3] |= 1 << (board[j] >> 2);
            s[board[k] & 3] |= 1 << (board[k] >> 2);
            const v = rankSuitMasks(s[0], s[1], s[2], s[3], false);
            if (v > best) best = v;
          }
        }
      }
    }
  }
  return best;
}

export function categoryOf(score, shortDeck = false) {
  const c = score >> CAT_SHIFT;
  if (!shortDeck) return c;
  if (c === 6) return CATEGORY.FLUSH;
  if (c === 5) return CATEGORY.FULL_HOUSE;
  return c;
}

const maskRanks = (mask) => {
  const out = [];
  for (let r = 12; r >= 0; r--) if (mask & (1 << r)) out.push(r);
  return out;
};

/** Plain-words name for a score from rankCards (standard deck). */
export function describeScore(score) {
  const cat = score >> CAT_SHIFT;
  const d = score & ((1 << CAT_SHIFT) - 1);
  switch (cat) {
    case 8:
      return d === 12
        ? { category: 'Royal Flush', name: 'Royal Flush' }
        : { category: 'Straight Flush', name: `Straight Flush, ${RANK_WORDS[d]} High` };
    case 7:
      return { category: 'Four Of A Kind', name: `Four Of A Kind, ${RANK_PLURALS[d >> 4]} (${RANK_WORDS[d & 15]} Kicker)` };
    case 6:
      return { category: 'Full House', name: `Full House, ${RANK_PLURALS[d >> 4]} Full Of ${RANK_PLURALS[d & 15]}` };
    case 5:
      return { category: 'Flush', name: `Flush, ${RANK_WORDS[HI[d]]} High` };
    case 4:
      return { category: 'Straight', name: `Straight, ${RANK_WORDS[d]} High` };
    case 3: {
      const k = maskRanks(d & 8191).map((r) => RANK_WORDS[r]).join(', ');
      return { category: 'Three Of A Kind', name: `Three Of A Kind, ${RANK_PLURALS[d >> 13]} (${k} Kickers)` };
    }
    case 2:
      return { category: 'Two Pair', name: `Two Pair, ${RANK_PLURALS[d >> 8]} And ${RANK_PLURALS[(d >> 4) & 15]} (${RANK_WORDS[d & 15]} Kicker)` };
    case 1: {
      const k = maskRanks(d & 8191).map((r) => RANK_WORDS[r]).join(', ');
      return { category: 'One Pair', name: `Pair Of ${RANK_PLURALS[d >> 13]} (${k} Kickers)` };
    }
    default: {
      const ranks = maskRanks(d);
      return { category: 'High Card', name: `${RANK_WORDS[ranks[0]]} High (${ranks.slice(1).map((r) => RANK_WORDS[r]).join(', ')} Kickers)` };
    }
  }
}

function remainingDeck(used, shortDeck) {
  const taken = new Uint8Array(52);
  for (const id of used) taken[id] = 1;
  const out = [];
  for (let id = shortDeck ? 16 : 0; id < 52; id++) if (!taken[id]) out.push(id);
  return out;
}

function assertDistinct(groups, shortDeck) {
  const all = groups.flat();
  for (const id of all) {
    if (!Number.isInteger(id) || id < 0 || id > 51) throw new RangeError('exactShowdown: unknown card');
    if (shortDeck && id < 16) throw new RangeError('exactShowdown: Short Deck has no card below a six');
  }
  if (new Set(all).size !== all.length) throw new RangeError('exactShowdown: each card can be used only once');
}

/**
 * Walk every way to complete the board and call `visit(scores)` with one
 * score per hand. `scores` is reused between calls.
 *
 * @param {object} spot
 * @param {number[][]} spot.hands Hole cards per player.
 * @param {number[]} [spot.board] Known board cards (0 to 5).
 * @param {number[]} [spot.dead] Folded or exposed cards.
 * @param {'holdem'|'omaha'|'short_deck'} [spot.game]
 * @returns {number} Number of boards visited.
 */
export function forEachRunout({ hands, board = [], dead = [], game = 'holdem' }, visit) {
  const shortDeck = game === 'short_deck';
  const omaha = game === 'omaha';
  assertDistinct([...hands, board, dead], shortDeck);
  if (board.length > 5) throw new RangeError('exactShowdown: a board has at most five cards');
  const deck = remainingDeck([...hands.flat(), ...board, ...dead], shortDeck);
  const need = 5 - board.length;
  const n = hands.length;
  const scores = new Int32Array(n);
  const full = board.slice();
  // Hold'em fast path: keep suit masks per hand, add board bits as we go.
  const hm = hands.map((h) => {
    const s = [0, 0, 0, 0];
    for (const c of h) s[c & 3] |= 1 << (c >> 2);
    return s;
  });
  const bm = [0, 0, 0, 0];
  for (const c of board) bm[c & 3] |= 1 << (c >> 2);
  let count = 0;
  const leaf = () => {
    if (omaha) {
      for (let p = 0; p < n; p++) scores[p] = rankOmaha(hands[p], full);
    } else {
      for (let p = 0; p < n; p++) {
        const h = hm[p];
        scores[p] = rankSuitMasks(h[0] | bm[0], h[1] | bm[1], h[2] | bm[2], h[3] | bm[3], shortDeck);
      }
    }
    count++;
    visit(scores, full);
  };
  const walk = (start, depth) => {
    if (depth === need) { leaf(); return; }
    const last = deck.length - (need - depth);
    for (let i = start; i <= last; i++) {
      const c = deck[i];
      const bit = 1 << (c >> 2);
      bm[c & 3] |= bit;
      full.push(c);
      walk(i + 1, depth + 1);
      full.pop();
      bm[c & 3] ^= bit;
    }
  };
  walk(0, 0);
  return count;
}

/**
 * Exact equity for known hands: every remaining board is dealt once.
 * Returns counts so callers can print any precision without rounding drift.
 * `equity[i]` is a fraction (0 to 1): wins plus an equal share of each tie.
 */
export function enumerateEquity(spot) {
  const n = spot.hands.length;
  const wins = new Array(n).fill(0);
  const ties = new Array(n).fill(0);
  const share = new Array(n).fill(0);
  const boards = forEachRunout(spot, (scores) => {
    let best = scores[0];
    let k = 1;
    for (let p = 1; p < n; p++) {
      if (scores[p] > best) { best = scores[p]; k = 1; } else if (scores[p] === best) k++;
    }
    if (k === 1) {
      for (let p = 0; p < n; p++) if (scores[p] === best) { wins[p]++; share[p] += 1; break; }
    } else {
      for (let p = 0; p < n; p++) if (scores[p] === best) { ties[p]++; share[p] += 1 / k; }
    }
  });
  return {
    exact: true,
    boards,
    wins,
    ties,
    equity: share.map((s) => (boards ? s / boards : 0)),
  };
}

/**
 * Heads-up summary in the shape the matchup registry stores:
 * { boards, winA, winB, tie } as counts.
 */
export function enumerateHeadsUp(handA, handB, { board = [], dead = [], game = 'holdem' } = {}) {
  const r = enumerateEquity({ hands: [handA, handB], board, dead, game });
  return { exact: true, boards: r.boards, winA: r.wins[0], winB: r.wins[1], tie: r.ties[0] };
}

/**
 * Exact Hold'em equity of one hand against one uniformly random hand:
 * every board and every opposing two-card holding is dealt once
 * (2,118,760 boards x 990 holdings = 2,097,572,400 showdowns preflop).
 * `onProgress(done, total)` is optional.
 */
export function enumerateVsRandomHoldem(hand, { board = [], dead = [] } = {}) {
  assertDistinct([hand, board, dead], false);
  const deck = remainingDeck([...hand, ...board, ...dead], false);
  const need = 5 - board.length;
  const hero = [0, 0, 0, 0];
  for (const c of hand) hero[c & 3] |= 1 << (c >> 2);
  const bm = [0, 0, 0, 0];
  for (const c of board) bm[c & 3] |= 1 << (c >> 2);
  const inBoard = new Uint8Array(52);
  let win = 0;
  let lose = 0;
  let tie = 0;
  const leaf = () => {
    const b0 = bm[0], b1 = bm[1], b2 = bm[2], b3 = bm[3];
    const mine = rankSuitMasks(hero[0] | b0, hero[1] | b1, hero[2] | b2, hero[3] | b3, false);
    const s = [b0, b1, b2, b3];
    for (let i = 0; i < deck.length - 1; i++) {
      const x = deck[i];
      if (inBoard[x]) continue;
      const xs = x & 3;
      const xb = 1 << (x >> 2);
      s[xs] |= xb;
      for (let j = i + 1; j < deck.length; j++) {
        const y = deck[j];
        if (inBoard[y]) continue;
        const ys = y & 3;
        const yb = 1 << (y >> 2);
        const keep = s[ys];
        s[ys] = keep | yb;
        const theirs = rankSuitMasks(s[0], s[1], s[2], s[3], false);
        s[ys] = keep;
        if (mine > theirs) win++; else if (mine < theirs) lose++; else tie++;
      }
      s[xs] ^= xb;
    }
  };
  const walk = (start, depth) => {
    if (depth === need) { leaf(); return; }
    const last = deck.length - (need - depth);
    for (let i = start; i <= last; i++) {
      const c = deck[i];
      const bit = 1 << (c >> 2);
      bm[c & 3] |= bit;
      inBoard[c] = 1;
      walk(i + 1, depth + 1);
      inBoard[c] = 0;
      bm[c & 3] ^= bit;
    }
  };
  walk(0, 0);
  return { exact: true, boards: win + lose + tie, winA: win, winB: lose, tie };
}

/** Small seeded generator (mulberry32) so sampled figures are reproducible. */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * SAMPLED (not exact): Omaha hand against one random hand of the same size.
 * Enumeration is out of reach (about 2 x 10^11 showdowns for four cards), so
 * this deals `trials` seeded random opponents and boards. The standard error
 * is at most 50 / sqrt(trials) percentage points.
 */
export function sampleOmahaVsRandomMonteCarlo(hand, { trials = 2000000, seed = 20261217 } = {}) {
  assertDistinct([hand], false);
  const deck = remainingDeck(hand, false);
  const rnd = seededRandom(seed);
  const need = hand.length + 5;
  let win = 0;
  let lose = 0;
  let tie = 0;
  for (let t = 0; t < trials; t++) {
    for (let i = 0; i < need; i++) {
      const j = i + Math.floor(rnd() * (deck.length - i));
      const tmp = deck[i]; deck[i] = deck[j]; deck[j] = tmp;
    }
    const opp = deck.slice(0, hand.length);
    const board = deck.slice(hand.length, need);
    const a = rankOmaha(hand, board);
    const b = rankOmaha(opp, board);
    if (a > b) win++; else if (a < b) lose++; else tie++;
  }
  return { exact: false, trials, seed, boards: trials, winA: win, winB: lose, tie };
}

/** Round counts to the registry's two-decimal percentages. */
export function headsUpPercentages({ boards, winA, winB, tie }) {
  const pct = (x) => Math.round((x / boards) * 10000) / 100;
  const eqA = Math.round(((winA + tie / 2) / boards) * 10000) / 100;
  return {
    winA: pct(winA),
    winB: pct(winB),
    tie: pct(tie),
    equityA: eqA,
    equityB: Math.round((100 - eqA) * 100) / 100,
  };
}
