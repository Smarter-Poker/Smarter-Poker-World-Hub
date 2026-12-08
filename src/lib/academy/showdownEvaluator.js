/**
 * Deterministic Texas Hold'em 5-to-7 Card Showdown & Kicker Evaluator
 * ===========================================================================
 * Pure JS, zero dependencies. Used by the Cheat Sheet "Who Wins This Showdown?"
 * resolver and Academy law tests to settle real home-game tie/kicker questions.
 * ===========================================================================
 */

export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
export const SUITS = ['s', 'h', 'd', 'c'];

const RANK_VALUE = Object.fromEntries(RANKS.map((r, i) => [r, i + 2]));
const VALUE_LABEL = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

const CATEGORY_NAMES = [
  'High Card',
  'One Pair',
  'Two Pair',
  'Three Of A Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four Of A Kind',
  'Straight Flush',
  'Royal Flush',
];

export function normalizeCardCode(code) {
  if (!code || typeof code !== 'string') return null;
  const trimmed = code.trim().replace('10', 'T');
  if (trimmed.length < 2) return null;
  const rank = trimmed[0].toUpperCase();
  const rawSuit = trimmed.slice(1).toLowerCase();
  const suitMap = { s: 's', '♠': 's', h: 'h', '♥': 'h', d: 'd', '♦': 'd', c: 'c', '♣': 'c' };
  const suit = suitMap[rawSuit];
  if (!RANK_VALUE[rank] || !suit) return null;
  return `${rank}${suit}`;
}

export function evaluateFiveCards(cards) {
  if (!Array.isArray(cards) || cards.length !== 5) {
    throw new Error(`evaluateFiveCards requires exactly 5 cards (received ${Array.isArray(cards) ? cards.length : typeof cards})`);
  }

  const seen = new Set();
  const parsed = cards.map((c) => {
    const norm = normalizeCardCode(c);
    if (!norm) throw new Error(`Invalid card: ${c}`);
    if (seen.has(norm)) throw new Error(`Duplicate card detected: ${norm}`);
    seen.add(norm);
    return { code: norm, v: RANK_VALUE[norm[0]], s: norm[1] };
  });

  const values = parsed.map((p) => p.v).sort((a, b) => b - a);
  const isFlush = parsed.every((p) => p.s === parsed[0].s);

  const uniqueVals = [...new Set(values)];
  let isStraight = false;
  let straightHigh = 0;
  if (uniqueVals.length === 5) {
    if (uniqueVals[0] - uniqueVals[4] === 4) {
      isStraight = true;
      straightHigh = uniqueVals[0];
    } else if (
      uniqueVals[0] === 14 &&
      uniqueVals[1] === 5 &&
      uniqueVals[2] === 4 &&
      uniqueVals[3] === 3 &&
      uniqueVals[4] === 2
    ) {
      isStraight = true;
      straightHigh = 5;
    }
  }

  const freq = new Map();
  for (const v of values) freq.set(v, (freq.get(v) || 0) + 1);
  const groups = [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);

  let category = 0;
  let tiebreakers = values;

  if (isStraight && isFlush) {
    category = straightHigh === 14 ? 9 : 8;
    tiebreakers = [straightHigh];
  } else if (groups[0][1] === 4) {
    category = 7;
    tiebreakers = [groups[0][0], groups[1][0]];
  } else if (groups[0][1] === 3 && groups[1][1] === 2) {
    category = 6;
    tiebreakers = [groups[0][0], groups[1][0]];
  } else if (isFlush) {
    category = 5;
    tiebreakers = values;
  } else if (isStraight) {
    category = 4;
    tiebreakers = [straightHigh];
  } else if (groups[0][1] === 3) {
    category = 3;
    tiebreakers = [groups[0][0], groups[1][0], groups[2][0]];
  } else if (groups[0][1] === 2 && groups[1][1] === 2) {
    category = 2;
    tiebreakers = [groups[0][0], groups[1][0], groups[2][0]];
  } else if (groups[0][1] === 2) {
    category = 1;
    tiebreakers = [groups[0][0], groups[1][0], groups[2][0], groups[3][0]];
  }

  const score =
    category * 1e10 +
    tiebreakers.reduce((acc, v, idx) => acc + v * Math.pow(15, 4 - idx), 0);

  return {
    category,
    categoryName: CATEGORY_NAMES[category],
    tiebreakers,
    score,
    bestFive: parsed.map((p) => p.code),
    description: describeHand(category, tiebreakers),
  };
}

function describeHand(category, tb) {
  const L = (v) => VALUE_LABEL[v] || String(v);
  switch (category) {
    case 9:
      return 'Royal Flush';
    case 8:
      return `Straight Flush (${L(tb[0])} High)`;
    case 7:
      return `Four Of A Kind, ${L(tb[0])}s (${L(tb[1])} Kicker)`;
    case 6:
      return `Full House, ${L(tb[0])}s Full Of ${L(tb[1])}s`;
    case 5:
      return `Flush (${L(tb[0])} High)`;
    case 4:
      return `Straight (${L(tb[0])} High)`;
    case 3:
      return `Three Of A Kind, ${L(tb[0])}s (${L(tb[1])}, ${L(tb[2])} Kickers)`;
    case 2:
      return `Two Pair, ${L(tb[0])}s & ${L(tb[1])}s (${L(tb[2])} Kicker)`;
    case 1:
      return `Pair Of ${L(tb[0])}s (${L(tb[1])}, ${L(tb[2])}, ${L(tb[3])} Kickers)`;
    default:
      return `High Card ${L(tb[0])} (${L(tb[1])} Next)`;
  }
}

export function evaluateBestHand(cards) {
  if (!Array.isArray(cards)) {
    throw new Error('evaluateBestHand requires an array of cards');
  }
  const norm = cards.map(normalizeCardCode).filter(Boolean);
  if (norm.length < 5) throw new Error('Need at least 5 valid cards');
  const seen = new Set();
  for (const code of norm) {
    if (seen.has(code)) {
      throw new Error(`Duplicate card detected: ${code}`);
    }
    seen.add(code);
  }
  if (norm.length === 5) return evaluateFiveCards(norm);

  let best = null;
  const n = norm.length;
  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const candidate = evaluateFiveCards([norm[a], norm[b], norm[c], norm[d], norm[e]]);
            if (!best || candidate.score > best.score) {
              best = candidate;
            }
          }
        }
      }
    }
  }
  return best;
}

export function resolveShowdown(playerAHole, playerBHole, boardCards) {
  const aCards = (playerAHole || []).map(normalizeCardCode).filter(Boolean);
  const bCards = (playerBHole || []).map(normalizeCardCode).filter(Boolean);
  const bBoard = (boardCards || []).map(normalizeCardCode).filter(Boolean);

  if (aCards.length !== 2 || bCards.length !== 2 || bBoard.length !== 5) {
    return { error: 'Select 2 Hole Cards For Player A, 2 For Player B, And 5 Board Cards.' };
  }
  const all = [...aCards, ...bCards, ...bBoard];
  if (new Set(all).size !== all.length) {
    return { error: 'Duplicate Card Detected. Every Card On The Table Must Be Unique.' };
  }

  const evalA = evaluateBestHand([...aCards, ...bBoard]);
  const evalB = evaluateBestHand([...bCards, ...bBoard]);

  let winner = 'split';
  let ruling = `Chopped Pot! Both Players Play The Exact Same 5-Card Hand: ${evalA.description}.`;
  if (evalA.score > evalB.score) {
    winner = 'A';
    if (evalA.category === evalB.category) {
      ruling = `Player A Wins On Tiebreaker / Kicker: ${evalA.description} Beats ${evalB.description}.`;
    } else {
      ruling = `Player A Wins: ${evalA.description} Beats ${evalB.description}.`;
    }
  } else if (evalB.score > evalA.score) {
    winner = 'B';
    if (evalA.category === evalB.category) {
      ruling = `Player B Wins On Tiebreaker / Kicker: ${evalB.description} Beats ${evalA.description}.`;
    } else {
      ruling = `Player B Wins: ${evalB.description} Beats ${evalA.description}.`;
    }
  }

  return {
    winner,
    ruling,
    playerA: evalA,
    playerB: evalB,
  };
}

export const normalizeCard = normalizeCardCode;

// ─── Fast 7-Card Integer Evaluator & Exact Hold'em Equity Engine ────────────

const SUIT_INDEX = { s: 0, h: 1, d: 2, c: 3 };
const RANK_INDEX = Object.fromEntries(RANKS.map((r, i) => [r, i]));

const FULL_DECK_INTS = Array.from({ length: 52 }, (_, i) => i);

const STRAIGHT_HIGH_TABLE = new Int8Array(8192);
const POPCOUNT_TABLE = new Uint8Array(8192);
const TOP5_SCORE_TABLE = new Int32Array(8192);

(() => {
  for (let mask = 0; mask < 8192; mask += 1) {
    let bits = 0;
    let x = mask;
    while (x) {
      bits += x & 1;
      x >>= 1;
    }
    POPCOUNT_TABLE[mask] = bits;

    // Straight high card: rank indices 0..12 map to values 2..14
    let high = 0;
    for (let top = 12; top >= 4; top -= 1) {
      const five = 0x1f << (top - 4);
      if ((mask & five) === five) {
        high = top + 2;
        break;
      }
    }
    // Wheel straight: A-2-3-4-5 => bits 12, 0, 1, 2, 3 => 0x100f
    if (!high && (mask & 0x100f) === 0x100f) {
      high = 5;
    }
    STRAIGHT_HIGH_TABLE[mask] = high;

    // Top 5 set bits packed into 20 bits (4 bits per rank value 2..14)
    let packed = 0;
    let found = 0;
    for (let r = 12; r >= 0 && found < 5; r -= 1) {
      if (mask & (1 << r)) {
        packed = (packed << 4) | (r + 2);
        found += 1;
      }
    }
    while (found < 5) {
      packed <<= 4;
      found += 1;
    }
    TOP5_SCORE_TABLE[mask] = packed;
  }
})();

function cardCodeToInt(code) {
  const norm = normalizeCardCode(code);
  if (!norm) return -1;
  return RANK_INDEX[norm[0]] * 4 + SUIT_INDEX[norm[1]];
}

const RANK_COUNTS_SCRATCH = new Uint8Array(13);

function scoreSevenCardsFast(c0, c1, c2, c3, c4, c5, c6) {
  RANK_COUNTS_SCRATCH.fill(0);
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let s3 = 0;

  let r = c0 >> 2;
  let bit = 1 << r;
  RANK_COUNTS_SCRATCH[r] += 1;
  switch (c0 & 3) { case 0: s0 |= bit; break; case 1: s1 |= bit; break; case 2: s2 |= bit; break; default: s3 |= bit; }

  r = c1 >> 2; bit = 1 << r; RANK_COUNTS_SCRATCH[r] += 1;
  switch (c1 & 3) { case 0: s0 |= bit; break; case 1: s1 |= bit; break; case 2: s2 |= bit; break; default: s3 |= bit; }

  r = c2 >> 2; bit = 1 << r; RANK_COUNTS_SCRATCH[r] += 1;
  switch (c2 & 3) { case 0: s0 |= bit; break; case 1: s1 |= bit; break; case 2: s2 |= bit; break; default: s3 |= bit; }

  r = c3 >> 2; bit = 1 << r; RANK_COUNTS_SCRATCH[r] += 1;
  switch (c3 & 3) { case 0: s0 |= bit; break; case 1: s1 |= bit; break; case 2: s2 |= bit; break; default: s3 |= bit; }

  r = c4 >> 2; bit = 1 << r; RANK_COUNTS_SCRATCH[r] += 1;
  switch (c4 & 3) { case 0: s0 |= bit; break; case 1: s1 |= bit; break; case 2: s2 |= bit; break; default: s3 |= bit; }

  r = c5 >> 2; bit = 1 << r; RANK_COUNTS_SCRATCH[r] += 1;
  switch (c5 & 3) { case 0: s0 |= bit; break; case 1: s1 |= bit; break; case 2: s2 |= bit; break; default: s3 |= bit; }

  r = c6 >> 2; bit = 1 << r; RANK_COUNTS_SCRATCH[r] += 1;
  switch (c6 & 3) { case 0: s0 |= bit; break; case 1: s1 |= bit; break; case 2: s2 |= bit; break; default: s3 |= bit; }

  let flushMask = 0;
  if (POPCOUNT_TABLE[s0] >= 5) flushMask = s0;
  else if (POPCOUNT_TABLE[s1] >= 5) flushMask = s1;
  else if (POPCOUNT_TABLE[s2] >= 5) flushMask = s2;
  else if (POPCOUNT_TABLE[s3] >= 5) flushMask = s3;

  if (flushMask) {
    const sfHigh = STRAIGHT_HIGH_TABLE[flushMask];
    if (sfHigh) {
      return ((sfHigh === 14 ? 9 : 8) << 20) | (sfHigh << 16);
    }
  }

  let quad = -1;
  let trips1 = -1;
  let trips2 = -1;
  let pair1 = -1;
  let pair2 = -1;

  for (let i = 12; i >= 0; i -= 1) {
    const cnt = RANK_COUNTS_SCRATCH[i];
    if (cnt === 4) {
      quad = i + 2;
    } else if (cnt === 3) {
      if (trips1 < 0) trips1 = i + 2;
      else if (trips2 < 0) trips2 = i + 2;
    } else if (cnt === 2) {
      if (pair1 < 0) pair1 = i + 2;
      else if (pair2 < 0) pair2 = i + 2;
    }
  }

  if (quad >= 0) {
    let kicker = 0;
    for (let i = 12; i >= 0; i -= 1) {
      if (RANK_COUNTS_SCRATCH[i] > 0 && i + 2 !== quad) {
        kicker = i + 2;
        break;
      }
    }
    return (7 << 20) | (quad << 16) | (kicker << 12);
  }

  if (trips1 >= 0 && (trips2 >= 0 || pair1 >= 0)) {
    const secondary = trips2 > pair1 ? trips2 : pair1;
    return (6 << 20) | (trips1 << 16) | (secondary << 12);
  }

  if (flushMask) {
    return (5 << 20) | TOP5_SCORE_TABLE[flushMask];
  }

  const allMask = s0 | s1 | s2 | s3;
  const stHigh = STRAIGHT_HIGH_TABLE[allMask];
  if (stHigh) {
    return (4 << 20) | (stHigh << 16);
  }

  if (trips1 >= 0) {
    let k0 = 0;
    let k1 = 0;
    for (let i = 12; i >= 0; i -= 1) {
      if (RANK_COUNTS_SCRATCH[i] > 0 && i + 2 !== trips1) {
        if (!k0) k0 = i + 2;
        else { k1 = i + 2; break; }
      }
    }
    return (3 << 20) | (trips1 << 16) | (k0 << 12) | (k1 << 8);
  }

  if (pair1 >= 0 && pair2 >= 0) {
    let k0 = 0;
    for (let i = 12; i >= 0; i -= 1) {
      if (RANK_COUNTS_SCRATCH[i] > 0 && i + 2 !== pair1 && i + 2 !== pair2) {
        k0 = i + 2;
        break;
      }
    }
    return (2 << 20) | (pair1 << 16) | (pair2 << 12) | (k0 << 8);
  }

  if (pair1 >= 0) {
    let k0 = 0;
    let k1 = 0;
    let k2 = 0;
    for (let i = 12; i >= 0; i -= 1) {
      if (RANK_COUNTS_SCRATCH[i] > 0 && i + 2 !== pair1) {
        if (!k0) k0 = i + 2;
        else if (!k1) k1 = i + 2;
        else { k2 = i + 2; break; }
      }
    }
    return (1 << 20) | (pair1 << 16) | (k0 << 12) | (k1 << 8) | (k2 << 4);
  }

  return TOP5_SCORE_TABLE[allMask];
}

function hashSeedFromCards(codes) {
  let h = 2166136261 >>> 0;
  const key = codes.join('|');
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 0x9e3779b9;
}

function makeSeededPrng(seed) {
  let state = seed >>> 0;
  return function nextUint32() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}

/**
 * Compute exact Texas Hold'em heads-up equity on Flop (990 runouts), Turn (44),
 * or River (1), and deterministic seeded 1,000-board Monte Carlo preflop.
 */
export function computeExactHoldemEquity(handA, handB, boardCards = []) {
  if (!Array.isArray(handA) || !Array.isArray(handB) || !Array.isArray(boardCards)) {
    return { error: 'Provide arrays for handA, handB, and boardCards.' };
  }
  if (handA.length !== 2 || handB.length !== 2) {
    return { error: 'Each player must have exactly 2 hole cards.' };
  }
  if (boardCards.length > 5) {
    return { error: 'Board cannot exceed 5 community cards.' };
  }

  const normA = handA.map(normalizeCardCode);
  const normB = handB.map(normalizeCardCode);
  const normBoard = boardCards.map(normalizeCardCode);
  if (normA.includes(null) || normB.includes(null) || normBoard.includes(null)) {
    return { error: 'Invalid card code provided.' };
  }

  const allCodes = [...normA, ...normB, ...normBoard];
  if (new Set(allCodes).size !== allCodes.length) {
    return { error: 'Duplicate card detected across hands and board.' };
  }

  const a0 = cardCodeToInt(normA[0]);
  const a1 = cardCodeToInt(normA[1]);
  const b0 = cardCodeToInt(normB[0]);
  const b1 = cardCodeToInt(normB[1]);
  const boardInts = normBoard.map(cardCodeToInt);

  const deadSet = new Set([a0, a1, b0, b1, ...boardInts]);
  const deck = FULL_DECK_INTS.filter((c) => !deadSet.has(c));

  let winsA = 0;
  let winsB = 0;
  let ties = 0;
  let totalBoards = 0;
  let exact = true;

  if (boardInts.length === 5) {
    const [d0, d1, d2, d3, d4] = boardInts;
    const sA = scoreSevenCardsFast(a0, a1, d0, d1, d2, d3, d4);
    const sB = scoreSevenCardsFast(b0, b1, d0, d1, d2, d3, d4);
    if (sA > sB) winsA = 1;
    else if (sB > sA) winsB = 1;
    else ties = 1;
    totalBoards = 1;
  } else if (boardInts.length === 4) {
    const [d0, d1, d2, d3] = boardInts;
    const len = deck.length;
    for (let i = 0; i < len; i += 1) {
      const river = deck[i];
      const sA = scoreSevenCardsFast(a0, a1, d0, d1, d2, d3, river);
      const sB = scoreSevenCardsFast(b0, b1, d0, d1, d2, d3, river);
      if (sA > sB) winsA += 1;
      else if (sB > sA) winsB += 1;
      else ties += 1;
    }
    totalBoards = len;
  } else if (boardInts.length === 3) {
    const [d0, d1, d2] = boardInts;
    const len = deck.length;
    for (let i = 0; i < len - 1; i += 1) {
      const turn = deck[i];
      for (let j = i + 1; j < len; j += 1) {
        const river = deck[j];
        const sA = scoreSevenCardsFast(a0, a1, d0, d1, d2, turn, river);
        const sB = scoreSevenCardsFast(b0, b1, d0, d1, d2, turn, river);
        if (sA > sB) winsA += 1;
        else if (sB > sA) winsB += 1;
        else ties += 1;
      }
    }
    totalBoards = (len * (len - 1)) / 2;
  } else {
    exact = false;
    const samples = 1000;
    const need = 5 - boardInts.length;
    const rng = makeSeededPrng(hashSeedFromCards(allCodes));
    const pool = deck.slice();
    const poolLen = pool.length;
    const fullBoard = new Int32Array(5);
    for (let k = 0; k < boardInts.length; k += 1) {
      fullBoard[k] = boardInts[k];
    }

    for (let trial = 0; trial < samples; trial += 1) {
      for (let s = 0; s < need; s += 1) {
        const j = s + (rng() % (poolLen - s));
        const tmp = pool[s];
        pool[s] = pool[j];
        pool[j] = tmp;
        fullBoard[boardInts.length + s] = pool[s];
      }
      const sA = scoreSevenCardsFast(a0, a1, fullBoard[0], fullBoard[1], fullBoard[2], fullBoard[3], fullBoard[4]);
      const sB = scoreSevenCardsFast(b0, b1, fullBoard[0], fullBoard[1], fullBoard[2], fullBoard[3], fullBoard[4]);
      if (sA > sB) winsA += 1;
      else if (sB > sA) winsB += 1;
      else ties += 1;
    }
    totalBoards = samples;
  }

  const winAPct = Math.round((winsA / totalBoards) * 1000) / 10;
  const winBPct = Math.round((winsB / totalBoards) * 1000) / 10;
  const tiePct = Math.round((ties / totalBoards) * 1000) / 10;
  const equityAPct = Math.round(((winsA + ties * 0.5) / totalBoards) * 1000) / 10;
  const equityBPct = Math.round((100 - equityAPct) * 10) / 10;

  return {
    winAPct,
    winBPct,
    tiePct,
    equityAPct,
    equityBPct,
    winsA,
    winsB,
    ties,
    totalBoards,
    exact,
  };
}
