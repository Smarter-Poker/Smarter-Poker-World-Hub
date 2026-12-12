/**
 * WAVE 17 MULTIWAY MDF, BURDEN-OF-DEFENSE & DETERMINISTIC EQUITY ENGINE
 * -----------------------------------------------------------------------------
 * Pure isomorphic ESM module (zero network, zero DB, zero side effects).
 * Implements exact Heads-Up & Multiway Burden-of-Defense MDF splits plus a
 * fast deterministic seeded Monte-Carlo 7-card evaluator for 2 to 6 active
 * players with zero Math.random flakiness and strict card collision rejection.
 */

const RANK_CHARS = '23456789TJQKA';
const RANK_TO_INDEX = Object.freeze({
  '2': 0,
  '3': 1,
  '4': 2,
  '5': 3,
  '6': 4,
  '7': 5,
  '8': 6,
  '9': 7,
  T: 8,
  J: 9,
  Q: 10,
  K: 11,
  A: 12,
});

const SUIT_TO_INDEX = Object.freeze({
  s: 0,
  h: 1,
  d: 2,
  c: 3,
  '\u2660': 0,
  '\u2665': 1,
  '\u2666': 2,
  '\u2663': 3,
});

function clampFinite(value, min, max, fallback = min) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function roundTo(value, decimals = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

export function computeMultiwayMdfAndDefense({
  potBb,
  betBb,
  activeDefenders = 2,
} = {}) {
  const pot = clampFinite(potBb, 0.01, 1000000, 10);
  const bet = clampFinite(betBb, 0, 1000000, 0);
  const defenders = Math.round(clampFinite(activeDefenders, 1, 8, 2));
  const totalPlayers = defenders + 1;

  let recommendedCbetFreqAdjustmentPct = 0;
  if (defenders === 2) recommendedCbetFreqAdjustmentPct = -18;
  else if (defenders === 3) recommendedCbetFreqAdjustmentPct = -32;
  else if (defenders >= 4) recommendedCbetFreqAdjustmentPct = -42;

  if (bet <= 0) {
    return {
      potBb: roundTo(pot, 2),
      betBb: 0,
      activeDefenders: defenders,
      totalPlayers,
      aggregateMdfPct: 100,
      perPlayerMdfPct: 100,
      potOddsPct: 0,
      recommendedCbetFreqAdjustmentPct,
      coachingSummary:
        'With no bet on the table, tighten multiway value thresholds and reduce continuation-bet frequency as extra defenders enter the pot.',
    };
  }

  const aggregateMdfPct = roundTo((pot / (pot + bet)) * 100, 2);
  const bluffBreakEvenFoldShare = bet / (pot + bet);
  // Exact burden-of-defense split: (1 - d)^N = bet / (pot + bet)
  const perPlayerMdfPct = roundTo((1 - Math.pow(bluffBreakEvenFoldShare, 1 / defenders)) * 100, 2);
  const potOddsPct = roundTo((bet / (pot + 2 * bet)) * 100, 2);

  const coachingSummary =
    defenders === 1
      ? `Heads-up facing a ${roundTo((bet / pot) * 100, 0)}% pot bet requires ${aggregateMdfPct}% total defense with ${potOddsPct}% raw pot odds.`
      : `In a ${totalPlayers}-way pot, burden of defense splits ${aggregateMdfPct}% aggregate MDF down to ${perPlayerMdfPct}% per defender, so fold marginal bluff-catchers and cut c-betting by ${Math.abs(recommendedCbetFreqAdjustmentPct)}%.`;

  return {
    potBb: roundTo(pot, 2),
    betBb: roundTo(bet, 2),
    activeDefenders: defenders,
    totalPlayers,
    aggregateMdfPct,
    perPlayerMdfPct,
    potOddsPct,
    recommendedCbetFreqAdjustmentPct,
    coachingSummary,
  };
}

function parseCardCode(raw) {
  if (typeof raw !== 'string') return null;
  let token = raw.trim();
  if (!token) return null;
  if (token.startsWith('10') && token.length === 3) {
    token = `T${token[2]}`;
  }
  if (token.length !== 2) return null;
  const rankIdx = RANK_TO_INDEX[token[0].toUpperCase()];
  const suitIdx = SUIT_TO_INDEX[token[1]] ?? SUIT_TO_INDEX[token[1].toLowerCase()];
  if (rankIdx === undefined || suitIdx === undefined) return null;
  return (rankIdx << 2) | suitIdx;
}

function parseCards(input) {
  if (input == null) return { ok: true, cards: [] };
  let tokens = [];
  if (Array.isArray(input)) {
    tokens = input.map((v) => String(v ?? '').trim()).filter(Boolean);
  } else if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return { ok: true, cards: [] };
    if (/[\s,|/-]/.test(trimmed)) {
      tokens = trimmed.split(/[\s,|/-]+/).filter(Boolean);
    } else {
      const normalized = trimmed.replace(/10/g, 'T');
      if (normalized.length % 2 !== 0) {
        return { ok: false, error: 'Malformed compact card string' };
      }
      for (let i = 0; i < normalized.length; i += 2) {
        tokens.push(normalized.slice(i, i + 2));
      }
    }
  } else {
    return { ok: false, error: 'Cards must be an array or string' };
  }

  const cards = [];
  for (const token of tokens) {
    const encoded = parseCardCode(token);
    if (encoded === null) {
      return { ok: false, error: `Invalid card token: ${token}` };
    }
    cards.push(encoded);
  }
  return { ok: true, cards };
}

function highestStraightFromMask(mask) {
  for (let high = 12; high >= 4; high -= 1) {
    const windowMask = 0x1f << (high - 4);
    if ((mask & windowMask) === windowMask) {
      return high;
    }
  }
  // Wheel straight: A-5-4-3-2 => bits 12,3,2,1,0 => 0x100F
  if ((mask & 0x100f) === 0x100f) return 3;
  return -1;
}

function packTopFiveFromMask(mask) {
  let score = 0;
  let found = 0;
  for (let r = 12; r >= 0 && found < 5; r -= 1) {
    if (mask & (1 << r)) {
      score = (score << 4) | r;
      found += 1;
    }
  }
  return score;
}

function evaluateSevenCards(c0, c1, c2, c3, c4, c5, c6) {
  const rankCounts = new Uint8Array(13);
  const suitCounts = new Uint8Array(4);
  const suitMasks = new Uint16Array(4);
  let allRankMask = 0;

  const cards = [c0, c1, c2, c3, c4, c5, c6];
  for (let i = 0; i < 7; i += 1) {
    const card = cards[i];
    const r = card >> 2;
    const s = card & 3;
    const bit = 1 << r;
    rankCounts[r] += 1;
    suitCounts[s] += 1;
    suitMasks[s] |= bit;
    allRankMask |= bit;
  }

  // Straight Flush / Flush check (in 7 cards, a 5+ card flush cannot coexist with quads or full house)
  for (let s = 0; s < 4; s += 1) {
    if (suitCounts[s] >= 5) {
      const sfHigh = highestStraightFromMask(suitMasks[s]);
      if (sfHigh >= 0) {
        return (8 << 20) | (sfHigh << 16);
      }
      return (5 << 20) | packTopFiveFromMask(suitMasks[s]);
    }
  }

  let quad = -1;
  let trip1 = -1;
  let trip2 = -1;
  let pair1 = -1;
  let pair2 = -1;
  const singles = [];

  for (let r = 12; r >= 0; r -= 1) {
    const count = rankCounts[r];
    if (count === 4) {
      quad = r;
    } else if (count === 3) {
      if (trip1 < 0) trip1 = r;
      else if (trip2 < 0) trip2 = r;
    } else if (count === 2) {
      if (pair1 < 0) pair1 = r;
      else if (pair2 < 0) pair2 = r;
    } else if (count === 1) {
      singles.push(r);
    }
  }

  // Four of a Kind
  if (quad >= 0) {
    let kicker = 0;
    for (let r = 12; r >= 0; r -= 1) {
      if (r !== quad && rankCounts[r] > 0) {
        kicker = r;
        break;
      }
    }
    return (7 << 20) | (quad << 16) | (kicker << 12);
  }

  // Full House
  if (trip1 >= 0 && (trip2 >= 0 || pair1 >= 0)) {
    const bestPair = Math.max(trip2, pair1);
    return (6 << 20) | (trip1 << 16) | (bestPair << 12);
  }

  // Straight
  const straightHigh = highestStraightFromMask(allRankMask);
  if (straightHigh >= 0) {
    return (4 << 20) | (straightHigh << 16);
  }

  // Three of a Kind
  if (trip1 >= 0) {
    const k0 = singles[0] ?? 0;
    const k1 = singles[1] ?? 0;
    return (3 << 20) | (trip1 << 16) | (k0 << 12) | (k1 << 8);
  }

  // Two Pair
  if (pair1 >= 0 && pair2 >= 0) {
    let kicker = 0;
    for (let r = 12; r >= 0; r -= 1) {
      if (r !== pair1 && r !== pair2 && rankCounts[r] > 0) {
        kicker = r;
        break;
      }
    }
    return (2 << 20) | (pair1 << 16) | (pair2 << 12) | (kicker << 8);
  }

  // One Pair
  if (pair1 >= 0) {
    const k0 = singles[0] ?? 0;
    const k1 = singles[1] ?? 0;
    const k2 = singles[2] ?? 0;
    return (1 << 20) | (pair1 << 16) | (k0 << 12) | (k1 << 8) | (k2 << 4);
  }

  // High Card
  return packTopFiveFromMask(allRankMask);
}

function createMulberry32(initialSeed) {
  let state = (initialSeed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deriveDeterministicSeed(baseSeed, hero, board, villainCount) {
  let h = (Number(baseSeed) || 1701) >>> 0;
  for (const c of hero) {
    h = Math.imul(h ^ (c + 17), 0x85ebca6b) >>> 0;
  }
  for (const c of board) {
    h = Math.imul(h ^ (c + 31), 0xc2b2ae35) >>> 0;
  }
  h = Math.imul(h ^ (villainCount + 97), 0x27d4eb2d) >>> 0;
  return h >>> 0;
}

export function estimateMultiwayHandEquity({
  heroCards,
  villainRangesCount = 2,
  boardCards = [],
  iterations = 1500,
  seed = 1701,
} = {}) {
  const parsedHero = parseCards(heroCards);
  if (!parsedHero.ok) {
    return { ok: false, error: parsedHero.error };
  }
  const hero = parsedHero.cards;
  if (hero.length !== 2) {
    return { ok: false, error: `Hold'em equity requires exactly 2 hero cards (received ${hero.length})` };
  }

  const parsedBoard = parseCards(boardCards);
  if (!parsedBoard.ok) {
    return { ok: false, error: parsedBoard.error };
  }
  const board = parsedBoard.cards;
  if (board.length !== 0 && (board.length < 3 || board.length > 5)) {
    return { ok: false, error: `Board must contain 0, 3, 4, or 5 cards (received ${board.length})` };
  }

  const dead = new Set();
  for (const card of [...hero, ...board]) {
    if (dead.has(card)) {
      const rank = RANK_CHARS[card >> 2];
      const suit = 'shdc'[card & 3];
      return { ok: false, error: `Duplicate card collision detected: ${rank}${suit}` };
    }
    dead.add(card);
  }

  const villainCount = Math.round(clampFinite(villainRangesCount, 1, 5, 2));
  const street =
    board.length === 0
      ? 'preflop'
      : board.length === 3
        ? 'flop'
        : board.length === 4
          ? 'turn'
          : 'river';

  const deck = [];
  for (let c = 0; c < 52; c += 1) {
    if (!dead.has(c)) deck.push(c);
  }

  const boardNeeded = 5 - board.length;
  const drawNeeded = boardNeeded + villainCount * 2;
  if (drawNeeded > deck.length) {
    return { ok: false, error: 'Insufficient remaining deck cards for requested player count' };
  }

  const sampleCount = Math.round(clampFinite(iterations, 100, 10000, 1500));
  const prng = createMulberry32(deriveDeterministicSeed(seed, hero, board, villainCount));

  let heroWins = 0;
  let heroTieShare = 0;
  let tieCount = 0;
  const deckLen = deck.length;

  for (let iter = 0; iter < sampleCount; iter += 1) {
    // Partial Fisher-Yates shuffle for only the cards needed in this rollout
    for (let i = 0; i < drawNeeded; i += 1) {
      const j = i + Math.floor(prng() * (deckLen - i));
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }

    const b0 = board.length > 0 ? board[0] : deck[0];
    const b1 = board.length > 1 ? board[1] : deck[1 - board.length];
    const b2 = board.length > 2 ? board[2] : deck[2 - board.length];
    const b3 = board.length > 3 ? board[3] : deck[3 - board.length];
    const b4 = board.length > 4 ? board[4] : deck[4 - board.length];

    const heroScore = evaluateSevenCards(hero[0], hero[1], b0, b1, b2, b3, b4);
    let maxScore = heroScore;
    let winners = 1;
    let heroIsBest = true;

    let cursor = boardNeeded;
    for (let v = 0; v < villainCount; v += 1) {
      const vScore = evaluateSevenCards(deck[cursor], deck[cursor + 1], b0, b1, b2, b3, b4);
      cursor += 2;
      if (vScore > maxScore) {
        maxScore = vScore;
        winners = 1;
        heroIsBest = false;
      } else if (vScore === maxScore) {
        winners += 1;
      }
    }

    if (heroIsBest) {
      if (winners === 1) {
        heroWins += 1;
      } else {
        heroTieShare += 1 / winners;
        tieCount += 1;
      }
    }
  }

  const heroEquityPct = roundTo(((heroWins + heroTieShare) / sampleCount) * 100, 2);
  const tiePct = roundTo((tieCount / sampleCount) * 100, 2);
  const perOpponentAvgEquityPct = roundTo(Math.max(0, 100 - heroEquityPct) / villainCount, 2);

  return {
    ok: true,
    heroEquityPct,
    tiePct,
    perOpponentAvgEquityPct,
    sampleCount,
    street,
    activePlayers: villainCount + 1,
  };
}
