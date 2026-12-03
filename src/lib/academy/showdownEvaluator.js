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
