/**
 * Bad beat jackpot qualifier enumeration: the exact counting behind every
 * qualifier frequency Smarter.Poker publishes.
 *
 * DEFINITION (stated on every surface that shows the odds):
 *   Two players are dealt two hole cards each and all five board cards are
 *   dealt. The pair "qualifies" for a tier when
 *     1. the losing hand is at least the tier's minimum hand,
 *     2. the winning hand strictly beats it (ties do not qualify), and
 *     3. both players play both hole cards: quads need a pocket pair of the
 *        quad rank; a full house or straight flush needs a best five-card
 *        hand that can be built with both hole cards.
 *
 * This file counts those deals exactly by walking all C(52,5) = 2,598,960
 * boards. Nothing is sampled. scripts/generate-bbj-qualifier-odds.mjs runs it
 * once and writes the committed data file bbjQualifierOdds.data.mjs; the
 * calculator reads that file and never re-enumerates in the browser.
 *
 * What it cannot know: how often real hands fold before showdown, a room's
 * minimum pot or minimum player count. The published frequency is therefore
 * a ceiling: it assumes every dealt hand reaches showdown.
 */

const SF = 8_000_000;
const QUADS = 7_000_000;
const FULL_HOUSE = 6_000_000;

const fullHouse = (tripsRank, pairRank) => FULL_HOUSE + tripsRank * 13 + pairRank;
const quads = (rank) => QUADS + rank * 13;

/** Ranks are 0 (deuce) to 12 (ace). minLoserValue is the weakest qualifying losing hand. */
export const BBJ_TIER_DEFINITIONS = Object.freeze([
  Object.freeze({ id: 'ACES_FULL_TENS', label: 'Aces Full Of Tens+ Beaten', minLoserValue: fullHouse(12, 8) }),
  Object.freeze({ id: 'ACES_FULL_KINGS', label: 'Aces Full Of Kings+ Beaten', minLoserValue: fullHouse(12, 11) }),
  Object.freeze({ id: 'QUAD_2S', label: 'Quad 2s+ Beaten', minLoserValue: quads(0) }),
  Object.freeze({ id: 'QUAD_8S', label: 'Quad 8s+ Beaten', minLoserValue: quads(6) }),
  Object.freeze({ id: 'QUAD_TENS', label: 'Quad Tens+ Beaten', minLoserValue: quads(8) }),
  Object.freeze({ id: 'QUAD_JACKS', label: 'Quad Jacks+ Beaten', minLoserValue: quads(9) }),
]);

/** Unordered two-player deals: C(52,5) boards x C(47,2) x C(45,2) / 2. */
export const BBJ_TOTAL_TWO_PLAYER_DEALS = (2598960 * 1081 * 990) / 2;

function straightHigh(mask) {
  for (let high = 12; high >= 4; high -= 1) {
    const window = 0b11111 << (high - 4);
    if ((mask & window) === window) return high;
  }
  // Wheel: A-2-3-4-5.
  if ((mask & 0b1000000001111) === 0b1000000001111) return 3;
  return -1;
}

/**
 * Value of the best five-card hand in 5 to 7 cards, for full houses and
 * better. Anything weaker returns 0: no weaker hand can qualify or beat a
 * qualifier. Cards are 0..51 with rank = card >> 2 and suit = card & 3.
 */
export function premiumHandValue(cards) {
  const counts = new Array(13).fill(0);
  const suitMasks = [0, 0, 0, 0];
  for (const c of cards) {
    counts[c >> 2] += 1;
    suitMasks[c & 3] |= 1 << (c >> 2);
  }
  let best = 0;
  for (let s = 0; s < 4; s += 1) {
    const high = straightHigh(suitMasks[s]);
    if (high >= 0) best = Math.max(best, SF + high);
  }
  if (best) return best;
  let quadRank = -1;
  let tripsRank = -1;
  for (let r = 12; r >= 0; r -= 1) {
    if (counts[r] === 4 && quadRank < 0) quadRank = r;
    if (counts[r] === 3 && tripsRank < 0) tripsRank = r;
  }
  if (quadRank >= 0) {
    let kicker = 0;
    for (let r = 12; r >= 0; r -= 1) {
      if (r !== quadRank && counts[r] > 0) { kicker = r; break; }
    }
    return QUADS + quadRank * 13 + kicker;
  }
  if (tripsRank >= 0) {
    for (let r = 12; r >= 0; r -= 1) {
      if (r !== tripsRank && counts[r] >= 2) return fullHouse(tripsRank, r);
    }
  }
  return 0;
}

const THREE_OF_FIVE = [
  [0, 1, 2], [0, 1, 3], [0, 1, 4], [0, 2, 3], [0, 2, 4],
  [0, 3, 4], [1, 2, 3], [1, 2, 4], [1, 3, 4], [2, 3, 4],
];

/**
 * Value of a hole-card pair on a board when it is a full house or better AND
 * both hole cards play; otherwise 0.
 */
export function bothCardsPlayValue(h1, h2, board) {
  const value = premiumHandValue([h1, h2, board[0], board[1], board[2], board[3], board[4]]);
  if (value < FULL_HOUSE) return 0;
  if (value >= QUADS && value < SF) {
    const quadRank = Math.floor((value - QUADS) / 13);
    return (h1 >> 2) === quadRank && (h2 >> 2) === quadRank ? value : 0;
  }
  for (const [a, b, c] of THREE_OF_FIVE) {
    if (premiumHandValue([h1, h2, board[a], board[b], board[c]]) === value) return value;
  }
  return 0;
}

/**
 * Every hole-card pair that holds a both-cards-play full house (aces full of
 * tens or better), quads or straight flush on this board.
 * @returns {Array<{h1:number,h2:number,value:number}>}
 */
export function qualifyingHolesOnBoard(board) {
  const onBoard = new Uint8Array(52);
  const rankCount = new Array(13).fill(0);
  const suitCount = [0, 0, 0, 0];
  for (const c of board) {
    onBoard[c] = 1;
    rankCount[c >> 2] += 1;
    suitCount[c & 3] += 1;
  }
  const seen = new Set();
  const out = [];
  const consider = (a, b) => {
    const h1 = Math.min(a, b);
    const h2 = Math.max(a, b);
    const key = h1 * 52 + h2;
    if (seen.has(key)) return;
    seen.add(key);
    const value = bothCardsPlayValue(h1, h2, board);
    if (value >= BBJ_TIER_DEFINITIONS[0].minLoserValue) out.push({ h1, h2, value });
  };

  // Quads with a pocket pair: the board holds exactly two of the rank.
  for (let r = 0; r < 13; r += 1) {
    if (rankCount[r] !== 2) continue;
    const rest = [];
    for (let s = 0; s < 4; s += 1) if (!onBoard[r * 4 + s]) rest.push(r * 4 + s);
    consider(rest[0], rest[1]);
  }
  // Straight flushes: both hole cards share a suit with three or more board cards.
  for (let s = 0; s < 4; s += 1) {
    if (suitCount[s] < 3) continue;
    const rest = [];
    for (let r = 0; r < 13; r += 1) if (!onBoard[r * 4 + s]) rest.push(r * 4 + s);
    for (let i = 0; i < rest.length; i += 1) {
      for (let j = i + 1; j < rest.length; j += 1) consider(rest[i], rest[j]);
    }
  }
  // Aces full: exactly three aces across the seven cards.
  const boardAces = rankCount[12];
  if (boardAces >= 1) {
    const acesLeft = [];
    for (let s = 0; s < 4; s += 1) if (!onBoard[48 + s]) acesLeft.push(48 + s);
    if (boardAces === 1) {
      // Pocket aces make aces full only when the board itself holds a pair.
      let boardPaired = false;
      for (let r = 0; r < 12; r += 1) if (rankCount[r] >= 2) boardPaired = true;
      for (let i = 0; boardPaired && i < acesLeft.length; i += 1) {
        for (let j = i + 1; j < acesLeft.length; j += 1) consider(acesLeft[i], acesLeft[j]);
      }
    } else if (boardAces === 2) {
      for (const ace of acesLeft) {
        for (let c = 0; c < 48; c += 1) if (!onBoard[c]) consider(ace, c);
      }
    } else if (boardAces === 3) {
      for (let a = 0; a < 48; a += 1) {
        if (onBoard[a]) continue;
        for (let b = a + 1; b < 48; b += 1) if (!onBoard[b]) consider(a, b);
      }
    }
  }
  return out;
}

/**
 * Qualifying two-player deals on one board, per tier: unordered pairs of
 * disjoint hole-card pairs where the weaker hand meets the tier minimum and
 * the stronger hand strictly beats it.
 * @returns {number[]} one count per BBJ_TIER_DEFINITIONS entry.
 */
export function qualifyingPairCountsOnBoard(board) {
  const holes = qualifyingHolesOnBoard(board);
  const counts = new Array(BBJ_TIER_DEFINITIONS.length).fill(0);
  for (let i = 0; i < holes.length; i += 1) {
    for (let j = i + 1; j < holes.length; j += 1) {
      const x = holes[i];
      const y = holes[j];
      if (x.value === y.value) continue;
      if (x.h1 === y.h1 || x.h1 === y.h2 || x.h2 === y.h1 || x.h2 === y.h2) continue;
      const loser = Math.min(x.value, y.value);
      for (let t = 0; t < counts.length; t += 1) {
        if (loser >= BBJ_TIER_DEFINITIONS[t].minLoserValue) counts[t] += 1;
      }
    }
  }
  return counts;
}

/** Walk every board. Takes a few seconds; run by the generator script only. */
export function enumerateBbjQualifierCounts() {
  const totals = new Array(BBJ_TIER_DEFINITIONS.length).fill(0);
  const board = [0, 0, 0, 0, 0];
  let boards = 0;
  for (let a = 0; a < 48; a += 1) {
    for (let b = a + 1; b < 49; b += 1) {
      for (let c = b + 1; c < 50; c += 1) {
        for (let d = c + 1; d < 51; d += 1) {
          for (let e = d + 1; e < 52; e += 1) {
            board[0] = a; board[1] = b; board[2] = c; board[3] = d; board[4] = e;
            boards += 1;
            const counts = qualifyingPairCountsOnBoard(board);
            for (let t = 0; t < totals.length; t += 1) totals[t] += counts[t];
          }
        }
      }
    }
  }
  return { boards, totals };
}
